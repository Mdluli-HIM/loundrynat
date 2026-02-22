const { z } = require("zod");
const mongoose = require("mongoose");

const Order = require("../models/Order");
const Payment = require("../models/Payment");

/**
 * Build a UTC day range for YYYY-MM-DD
 */
function getUtcDayRange(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map((x) => parseInt(x, 10));
  if (!y || !m || !d) return null;

  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { start, end };
}

const dailySummaryQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

async function dailySummary(req, res, next) {
  try {
    const { date } = dailySummaryQuerySchema.parse(req.query);
    const range = getUtcDayRange(date);
    if (!range) {
      return res.status(400).json({ code: "VALIDATION_ERROR", message: "Invalid date format" });
    }

    const { start, end } = range;

    const [ordersCreated, collectedAgg, revenueAgg] = await Promise.all([
      Order.countDocuments({ createdAt: { $gte: start, $lte: end } }),

      Order.aggregate([
        {
          $match: {
            status: "COLLECTED",
            collectedAt: { $gte: start, $lte: end }
          }
        },
        {
          $project: {
            createdAt: 1,
            collectedAt: 1,
            weightKg: { $ifNull: ["$weightKg", 0] }
          }
        },
        {
          $addFields: {
            turnaroundMinutes: {
              $divide: [{ $subtract: ["$collectedAt", "$createdAt"] }, 1000 * 60]
            }
          }
        },
        {
          $group: {
            _id: null,
            ordersCollected: { $sum: 1 },
            totalKgProcessed: { $sum: "$weightKg" },
            averageTurnaroundMinutes: { $avg: "$turnaroundMinutes" }
          }
        }
      ]),

      Payment.aggregate([
        {
          $match: {
            status: "CAPTURED",
            createdAt: { $gte: start, $lte: end }
          }
        },
        {
          $group: {
            _id: null,
            totalRevenueCaptured: { $sum: "$amount" }
          }
        }
      ])
    ]);

    const collected = collectedAgg[0] || {
      ordersCollected: 0,
      totalKgProcessed: 0,
      averageTurnaroundMinutes: null
    };

    const revenue = revenueAgg[0] || { totalRevenueCaptured: 0 };

    return res.json({
      date,
      currency: "ZAR",
      ordersCreated,
      ordersCollected: collected.ordersCollected,
      totalRevenueCaptured: Number(revenue.totalRevenueCaptured || 0),
      totalKgProcessed: Number(collected.totalKgProcessed || 0),
      averageTurnaroundMinutes:
        collected.averageTurnaroundMinutes === null ? null : Number(collected.averageTurnaroundMinutes)
    });
  } catch (err) {
    next(err);
  }
}

const outstandingQuerySchema = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional()
});

async function outstandingBalances(req, res, next) {
  try {
    const parsed = outstandingQuerySchema.parse(req.query);

    const page = Math.max(parseInt(parsed.page || "1", 10), 1);
    const pageSize = Math.min(Math.max(parseInt(parsed.pageSize || "25", 10), 1), 200);

    const match = {
      balanceDue: { $gt: 0 },
      status: { $nin: ["COLLECTED", "CANCELLED"] }
    };

    const pipeline = [
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "customers",
          localField: "customerId",
          foreignField: "_id",
          as: "customer"
        }
      },
      { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          orderId: "$_id",
          orderNumber: 1,
          customerId: "$customerId",
          phoneE164: "$customer.phoneE164",
          firstName: "$customer.firstName",
          lastName: "$customer.lastName",
          balanceDue: 1,
          status: 1,
          createdAt: 1
        }
      },
      {
        $facet: {
          items: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
          total: [{ $count: "count" }]
        }
      }
    ];

    const result = await Order.aggregate(pipeline);
    const total = result?.[0]?.total?.[0]?.count || 0;
    const items = result?.[0]?.items || [];

    return res.json({ page, pageSize, total, items });
  } catch (err) {
    next(err);
  }
}

const leaderboardQuerySchema = z.object({
  metric: z.enum(["totalSpend", "totalKg", "totalOrders"]),
  limit: z.string().optional()
});

async function customerLeaderboard(req, res, next) {
  try {
    const { metric, limit } = leaderboardQuerySchema.parse(req.query);
    const n = Math.min(Math.max(parseInt(limit || "20", 10), 1), 100);

    let pipeline;

    // Metric = totalSpend (base from payments, join orders for customerId + kg + order count)
    if (metric === "totalSpend") {
      pipeline = [
        { $match: { status: "CAPTURED" } },
        {
          $lookup: {
            from: "orders",
            localField: "orderId",
            foreignField: "_id",
            as: "order"
          }
        },
        { $unwind: "$order" },
        {
          $group: {
            _id: "$order.customerId",
            totalSpend: { $sum: "$amount" },
            totalOrders: {
              $sum: { $cond: [{ $eq: ["$order.status", "COLLECTED"] }, 1, 0] }
            },
            totalKg: {
              $sum: {
                $cond: [
                  { $eq: ["$order.status", "COLLECTED"] },
                  { $ifNull: ["$order.weightKg", 0] },
                  0
                ]
              }
            }
          }
        },
        { $sort: { totalSpend: -1 } },
        { $limit: n },
        {
          $lookup: {
            from: "customers",
            localField: "_id",
            foreignField: "_id",
            as: "customer"
          }
        },
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            customerId: "$_id",
            phoneE164: "$customer.phoneE164",
            firstName: "$customer.firstName",
            lastName: "$customer.lastName",
            totalSpend: 1,
            totalKg: 1,
            totalOrders: 1
          }
        }
      ];
    } else {
      // Metric = totalKg or totalOrders (base from collected orders, then lookup payments by orderIds)
      const sortField = metric === "totalKg" ? "totalKg" : "totalOrders";

      pipeline = [
        { $match: { status: "COLLECTED" } },
        {
          $group: {
            _id: "$customerId",
            orderIds: { $addToSet: "$_id" },
            totalOrders: { $sum: 1 },
            totalKg: { $sum: { $ifNull: ["$weightKg", 0] } }
          }
        },
        {
          $lookup: {
            from: "payments",
            let: { orderIds: "$orderIds" },
            pipeline: [
              {
                $match: {
                  $expr: { $in: ["$orderId", "$$orderIds"] },
                  status: "CAPTURED"
                }
              },
              { $group: { _id: null, totalSpend: { $sum: "$amount" } } }
            ],
            as: "pay"
          }
        },
        {
          $addFields: {
            totalSpend: { $ifNull: [{ $arrayElemAt: ["$pay.totalSpend", 0] }, 0] }
          }
        },
        { $sort: { [sortField]: -1 } },
        { $limit: n },
        {
          $lookup: {
            from: "customers",
            localField: "_id",
            foreignField: "_id",
            as: "customer"
          }
        },
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            customerId: "$_id",
            phoneE164: "$customer.phoneE164",
            firstName: "$customer.firstName",
            lastName: "$customer.lastName",
            totalSpend: 1,
            totalKg: 1,
            totalOrders: 1
          }
        }
      ];
    }

    const items = await mongoose.model("Order").aggregate(pipeline);

    return res.json({
      metric,
      currency: "ZAR",
      items
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  dailySummary,
  outstandingBalances,
  customerLeaderboard
};