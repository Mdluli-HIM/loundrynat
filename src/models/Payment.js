const mongoose = require("mongoose");

const PAYMENT_METHODS = ["CASH", "CARD", "EFT", "OTHER"];
const PAYMENT_STATUSES = ["CAPTURED", "REFUNDED", "VOID"];

const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },

    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: "CAPTURED", required: true },

    // We'll add staff later when auth exists
    capturedByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },

    // Optional idempotency key support
    idempotencyKey: { type: String, default: null }
  },
  { timestamps: true }
);

// Prevent duplicate payment creation when Idempotency-Key is provided
paymentSchema.index({ orderId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

paymentSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model("Payment", paymentSchema);