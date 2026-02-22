const mongoose = require("mongoose");

const TYPES = ["ORDER_CREATED", "ORDER_READY", "PICKUP_REMINDER"];
const CHANNELS = ["SMS"];
const STATUSES = ["QUEUED", "SENT", "DELIVERED", "UNDELIVERED", "FAILED"];

const notificationSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
      index: true,
    },

    type: { type: String, enum: TYPES, required: true },
    channel: { type: String, enum: CHANNELS, default: "SMS" },

    to: { type: String, required: true },
    message: { type: String, required: true },

    provider: { type: String, default: "twilio" },
    providerMessageId: { type: String, default: null, index: true }, // Twilio MessageSid
    providerStatus: { type: String, default: null }, // queued/sent/delivered/...
    errorCode: { type: String, default: null },

    status: { type: String, enum: STATUSES, default: "QUEUED", index: true },
    error: { type: String, default: null },
  },
  { timestamps: true },
);

notificationSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model("Notification", notificationSchema);
