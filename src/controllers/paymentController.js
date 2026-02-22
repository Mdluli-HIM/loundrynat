const mongoose = require("mongoose");
const { z } = require("zod");

const Order = require("../models/Order");
const Payment = require("../models/Payment");

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

const createPaymentSchema = z.object({
  amount: z.number().min(0.01),
  method: z.enum(["CASH", "CARD", "EFT", "OTHER"])
});

async function listOrderPayments(req, res, next) {
  try {
    const { orderId } = req.params;

    if (!isValidObjectId(orderId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
    }

    const payments = await Payment.find({ orderId }).sort({ createdAt: -1 });
    res.json(payments);
  } catch (err) {
    next(err);
  }
}

async function createOrderPayment(req, res, next) {
  const session = await mongoose.startSession();

  try {
    const { orderId } = req.params;

    if (!isValidObjectId(orderId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
    }

    const body = createPaymentSchema.parse(req.body);
    const idempotencyKey = req.get("Idempotency-Key") || null;

    // If client retries with same Idempotency-Key, return the original payment
    if (idempotencyKey) {
      const existing = await Payment.findOne({ orderId, idempotencyKey });
      if (existing) {
        req.audit.add({ action: "PAYMENT_IDEMPOTENT_REPLAY", resourceType: "PAYMENT", resourceId: existing.id, metadata: { orderId } });
        return res.status(200).json(existing);
      }
    }

    // Try transaction first (best correctness). If your MongoDB doesn't support txns,
    // this will throw and we fallback below.
    let createdPayment = null;

    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        const e = new Error("Order not found");
        e.statusCode = 404;
        e.code = "NOT_FOUND";
        throw e;
      }

      if (["CANCELLED"].includes(order.status)) {
        const e = new Error("Cannot take payment for a cancelled order");
        e.statusCode = 422;
        e.code = "ORDER_NOT_PAYABLE";
        throw e;
      }

      // Prevent overpayment (simple policy for v1)
      if (body.amount > order.balanceDue) {
        const e = new Error("Payment exceeds balanceDue");
        e.statusCode = 422;
        e.code = "PAYMENT_EXCEEDS_BALANCE";
        throw e;
      }

      createdPayment = await Payment.create(
        [
          {
            orderId,
            amount: body.amount,
            method: body.method,
            status: "CAPTURED",
            capturedByStaffId: req.user?.id ?? null,
            idempotencyKey
          }
        ],
        { session }
      );

      order.balanceDue = Math.max(0, order.balanceDue - body.amount);
      await order.save({ session });
    });

    // Payment.create with array returns array
    const paymentDoc = Array.isArray(createdPayment) ? createdPayment[0] : createdPayment;

    req.audit.add({
      action: "PAYMENT_CAPTURED",
      resourceType: "PAYMENT",
      resourceId: paymentDoc.id,
      metadata: { orderId, amount: paymentDoc.amount, method: paymentDoc.method },
    });

    return res.status(201).json(paymentDoc);
  } catch (err) {
    // Duplicate idempotency key race -> return existing
    if (err && err.code === 11000) {
      const idempotencyKey = req.get("Idempotency-Key") || null;
      if (idempotencyKey) {
        const existing = await Payment.findOne({ orderId: req.params.orderId, idempotencyKey });
        if (existing) {
          req.audit.add({ action: "PAYMENT_IDEMPOTENT_REPLAY", resourceType: "PAYMENT", resourceId: existing.id, metadata: { orderId: req.params.orderId } });
          return res.status(200).json(existing);
        }
      }
      return res.status(409).json({ code: "CONFLICT", message: "Duplicate payment" });
    }

    // Transaction not supported fallback: atomic balance update + payment insert
    const msg = String(err?.message || "");
    const txnNotSupported =
      msg.includes("Transaction numbers are only allowed") ||
      msg.includes("replica set") ||
      msg.includes("Transaction") ||
      msg.includes("withTransaction");

    if (txnNotSupported) {
      try {
        const { orderId } = req.params;
        const body = createPaymentSchema.parse(req.body);
        const idempotencyKey = req.get("Idempotency-Key") || null;

        if (idempotencyKey) {
          const existing = await Payment.findOne({ orderId, idempotencyKey });
          if (existing) {
            req.audit.add({ action: "PAYMENT_IDEMPOTENT_REPLAY", resourceType: "PAYMENT", resourceId: existing.id, metadata: { orderId } });
            return res.status(200).json(existing);
          }
        }

        // Atomic update: only decrement if enough balance remains
        const updatedOrder = await Order.findOneAndUpdate(
          { _id: orderId, status: { $ne: "CANCELLED" }, balanceDue: { $gte: body.amount } },
          { $inc: { balanceDue: -body.amount } },
          { new: true }
        );

        if (!updatedOrder) {
          return res.status(422).json({
            code: "PAYMENT_REJECTED",
            message: "Order not payable or payment exceeds balanceDue"
          });
        }

        const payment = await Payment.create({
          orderId,
          amount: body.amount,
          method: body.method,
          status: "CAPTURED",
          capturedByStaffId: req.user?.id ?? null,
          idempotencyKey
        });

        req.audit.add({
          action: "PAYMENT_CAPTURED",
          resourceType: "PAYMENT",
          resourceId: payment.id,
          metadata: { orderId, amount: payment.amount, method: payment.method },
        });

        return res.status(201).json(payment);
      } catch (fallbackErr) {
        return next(fallbackErr);
      }
    }

    // Normal error mapping
    if (err.statusCode) {
      return res.status(err.statusCode).json({ code: err.code || "ERROR", message: err.message });
    }

    next(err);
  } finally {
    session.endSession();
  }
}

module.exports = { listOrderPayments, createOrderPayment };