const mongoose = require("mongoose");
const { z } = require("zod");

const Order = require("../models/Order");
const Customer = require("../models/Customer");
const Service = require("../models/Service");

const { computeQuote } = require("../services/pricingEngine");
const { generateOrderNumber } = require("../utils/orderNumber");
const {
  generatePickupCode,
  randomSalt,
  hashPickupCode,
  verifyPickupCode,
} = require("../utils/pickupCode");
const { normalizePhoneE164 } = require("../utils/phone");
const { encryptString, decryptString } = require("../utils/cryptoBox"); // decryptString not used here, ok
const { enqueueOrderEvent } = require("../services/outbox");

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

// ---- Validation ----
const createOrderSchema = z.object({
  customerId: z.string().min(1),
  serviceId: z.string().min(1),
  weightKg: z.number().min(0).optional().nullable(),
  itemCount: z.number().int().min(0).optional().nullable(),
  modifiers: z.record(z.string(), z.unknown()).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateOrderSchema = z.object({
  notes: z.string().trim().max(500).optional().nullable(),
});

const collectSchema = z
  .object({
    pickupCode: z.string().trim().min(4).max(20).optional(),
    phoneE164: z.string().trim().optional(),
  })
  .refine((v) => !!v.pickupCode || !!v.phoneE164, {
    message: "Provide pickupCode or phoneE164",
  });

// ---- State machine ----
function canTransition(from, to) {
  const allowed = {
    PENDING: ["IN_PROCESS", "CANCELLED"],
    IN_PROCESS: ["READY", "CANCELLED"],
    READY: ["COLLECTED"], // keep cancel from READY as policy decision later
    COLLECTED: [],
    CANCELLED: [],
  };
  return (allowed[from] || []).includes(to);
}

function invalidTransition(res, from, to) {
  return res.status(409).json({
    code: "INVALID_STATE_TRANSITION",
    message: `Cannot transition from ${from} to ${to}`,
  });
}

// ---- Handlers ----
async function listOrders(req, res, next) {
  try {
    const page = Math.max(parseInt(req.query.page || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(req.query.pageSize || "25", 10), 1),
      200,
    );

    const filter = {};

    if (req.query.status) filter.status = String(req.query.status);

    if (req.query.customerId && isValidObjectId(req.query.customerId)) {
      filter.customerId = req.query.customerId;
    }

    // date=YYYY-MM-DD => createdAt within that day
    if (req.query.date) {
      const d = new Date(String(req.query.date));
      if (!Number.isNaN(d.getTime())) {
        const start = new Date(
          Date.UTC(
            d.getUTCFullYear(),
            d.getUTCMonth(),
            d.getUTCDate(),
            0,
            0,
            0,
          ),
        );
        const end = new Date(
          Date.UTC(
            d.getUTCFullYear(),
            d.getUTCMonth(),
            d.getUTCDate(),
            23,
            59,
            59,
            999,
          ),
        );
        filter.createdAt = { $gte: start, $lte: end };
      }
    }

    const [total, items] = await Promise.all([
      Order.countDocuments(filter),
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize),
    ]);

    res.json({ page, pageSize, total, items });
  } catch (err) {
    next(err);
  }
}

async function createOrder(req, res, next) {
  try {
    const input = createOrderSchema.parse(req.body);

    if (
      !isValidObjectId(input.customerId) ||
      !isValidObjectId(input.serviceId)
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid customerId or serviceId",
      });
    }

    const [customer, service] = await Promise.all([
      Customer.findById(input.customerId),
      Service.findById(input.serviceId),
    ]);

    if (!customer)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Customer not found" });
    if (!service || !service.active)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Service not found or inactive" });

    // Compute pricing deterministically
    let quote;
    try {
      quote = computeQuote(service, {
        weightKg: input.weightKg ?? null,
        itemCount: input.itemCount ?? null,
        modifiers: input.modifiers ?? null,
      });
    } catch (e) {
      return res
        .status(400)
        .json({ code: e.code || "VALIDATION_ERROR", message: e.message });
    }

    // Generate orderNumber + pickup code (return code ONCE)
    const orderNumber = generateOrderNumber("LND");
    const pickupCode = generatePickupCode();
    const salt = randomSalt();
    const pickupCodeHash = hashPickupCode(pickupCode, salt);
    const enc = encryptString(pickupCode);

    const created = await Order.create({
      orderNumber,
      pickupCodeHash,
      pickupCodeSalt: salt,

      pickupCodeEnc: enc.ciphertextB64,
      pickupCodeEncIv: enc.ivB64,
      pickupCodeEncTag: enc.tagB64,

      status: "PENDING",
      customerId: customer.id,
      serviceId: service.id,
      createdByStaffId: req.user?.id ?? null,
      weightKg: input.weightKg ?? null,
      itemCount: input.itemCount ?? null,
      notes: input.notes ?? null,
      pricingSnapshot: quote.pricingSnapshot,
      totalAmount: quote.total,
      balanceDue: quote.total,
      readyAt: null,
      collectedAt: null,
      cancelledAt: null
    });

    // Enqueue outbox event (idempotent)
    await enqueueOrderEvent("ORDER_CREATED", created.id);

    req.audit.add({
      action: "ORDER_CREATE",
      resourceType: "ORDER",
      resourceId: created.id,
      metadata: { orderNumber: created.orderNumber, totalAmount: created.totalAmount, customerId: created.customerId },
    });

    return res.status(201).json({ order: created, pickupCode });
  } catch (err) {
    // rare orderNumber collision
    if (err && err.code === 11000) {
      return res.status(409).json({
        code: "CONFLICT",
        message: "Duplicate order number, retry request",
      });
    }
    next(err);
  }
}

async function getOrder(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const order = await Order.findById(orderId);
    if (!order)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    res.json(order);
  } catch (err) {
    next(err);
  }
}

async function updateOrder(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const patch = updateOrderSchema.parse(req.body);

    const updated = await Order.findByIdAndUpdate(
      orderId,
      { $set: patch },
      { new: true, runValidators: true },
    );

    if (!updated)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function startProcessing(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const order = await Order.findById(orderId);
    if (!order)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    if (!canTransition(order.status, "IN_PROCESS"))
      return invalidTransition(res, order.status, "IN_PROCESS");

    order.status = "IN_PROCESS";
    await order.save();

    req.audit.add({ action: "ORDER_START_PROCESSING", resourceType: "ORDER", resourceId: order.id });

    res.json(order);
  } catch (err) {
    next(err);
  }
}

async function markReady(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const order = await Order.findById(orderId);
    if (!order)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    if (!canTransition(order.status, "READY"))
      return invalidTransition(res, order.status, "READY");

    order.status = "READY";
    order.readyAt = new Date();
    order.readyByStaffId = req.user?.id ?? null;
    await order.save();

    req.audit.add({ action: "ORDER_MARK_READY", resourceType: "ORDER", resourceId: order.id });

    await enqueueOrderEvent("ORDER_READY", order.id);
    res.json(order);
  } catch (err) {
    next(err);
  }
}

async function collectOrder(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const body = collectSchema.parse(req.body);

    // Need pickup hash fields => explicitly select them
    const order = await Order.findById(orderId).select(
      "+pickupCodeHash +pickupCodeSalt",
    );
    if (!order)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    if (!canTransition(order.status, "COLLECTED"))
      return invalidTransition(res, order.status, "COLLECTED");

    const requirePaid =
      String(process.env.REQUIRE_PAID_BEFORE_COLLECT || "false") === "true";
    if (requirePaid && order.balanceDue > 0) {
      return res.status(422).json({
        code: "OUTSTANDING_BALANCE",
        message:
          "Order has an outstanding balance and cannot be collected yet",
      });
    }

    // Verification options:
    // A) pickupCode (recommended)
    // B) phoneE164 must match the order's customer phone (we allow it for now; can tighten policy later)
    let verified = false;

    if (body.pickupCode) {
      verified = verifyPickupCode(
        body.pickupCode,
        order.pickupCodeSalt,
        order.pickupCodeHash,
      );
    } else if (body.phoneE164) {
      const phone = normalizePhoneE164(body.phoneE164);
      const customer = await Customer.findById(order.customerId);
      if (customer && customer.phoneE164 === phone) verified = true;
    }

    if (!verified) {
      return res.status(422).json({
        code: "PICKUP_VERIFICATION_FAILED",
        message: "Invalid pickup verification",
      });
    }

    order.status = "COLLECTED";
    order.collectedAt = new Date();
    order.collectedByStaffId = req.user?.id ?? null;
    await order.save();

    req.audit.add({ action: "ORDER_COLLECT", resourceType: "ORDER", resourceId: order.id });

    // later: update customer stats + capture payment policy + events
    res.json(order.toJSON());
  } catch (err) {
    next(err);
  }
}

async function cancelOrder(req, res, next) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    const order = await Order.findById(orderId);
    if (!order)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Order not found" });

    if (!canTransition(order.status, "CANCELLED"))
      return invalidTransition(res, order.status, "CANCELLED");

    order.status = "CANCELLED";
    order.cancelledAt = new Date();
    order.cancelledByStaffId = req.user?.id ?? null;
    await order.save();

    req.audit.add({ action: "ORDER_CANCEL", resourceType: "ORDER", resourceId: order.id, metadata: { cancelledAt: order.cancelledAt } });

    res.json(order);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listOrders,
  createOrder,
  getOrder,
  updateOrder,
  startProcessing,
  markReady,
  collectOrder,
  cancelOrder,
};
