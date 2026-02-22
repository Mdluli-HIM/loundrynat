const mongoose = require("mongoose");

const STATUSES = ["PENDING", "PROCESSING", "PROCESSED", "FAILED"];
const TYPES = ["ORDER_CREATED", "ORDER_READY", "PICKUP_REMINDER"];

const outboxEventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: TYPES, required: true },
    dedupeKey: { type: String, required: true, unique: true, index: true },

    aggregateType: { type: String, default: "ORDER" },
    aggregateId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },

    status: { type: String, enum: STATUSES, default: "PENDING", index: true },

    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date(), index: true },

    lockedAt: { type: Date, default: null },
    lockToken: { type: String, default: null, index: true },

    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    lastError: { type: String, default: null },

    processedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model("OutboxEvent", outboxEventSchema);