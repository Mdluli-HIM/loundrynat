const mongoose = require("mongoose");

const ORDER_STATUSES = [
  "PENDING",
  "IN_PROCESS",
  "READY",
  "COLLECTED",
  "CANCELLED",
];

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },

    // Store only hash + salt, never the raw pickup code
    pickupCodeHash: { type: String, required: true, select: false },
    pickupCodeSalt: { type: String, required: true, select: false },

    // Encrypted pickup code for notifications (never returned via API)
    pickupCodeEnc: { type: String, required: true, select: false },
    pickupCodeEncIv: { type: String, required: true, select: false },
    pickupCodeEncTag: { type: String, required: true, select: false },

    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
      default: "PENDING",
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },

    weightKg: { type: Number, default: null, min: 0 },
    itemCount: { type: Number, default: null, min: 0 },

    notes: { type: String, trim: true, default: null },

    pricingSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    totalAmount: { type: Number, required: true, min: 0 },
    balanceDue: { type: Number, required: true, min: 0 },

    readyAt: { type: Date, default: null },
    collectedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },

    createdByStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
      index: true,
    },
    readyByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
    collectedByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
    cancelledByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
  },
  { timestamps: true },
);

orderSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;

    // Ensure these never leak even if selected
    delete ret.pickupCodeHash;
    delete ret.pickupCodeSalt;
    delete ret.pickupCodeEnc;
    delete ret.pickupCodeEncIv;
    delete ret.pickupCodeEncTag;

    return ret;
  },
});

module.exports = mongoose.model("Order", orderSchema);
