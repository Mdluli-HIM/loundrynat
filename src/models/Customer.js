const mongoose = require("mongoose");

const customerStatsSchema = new mongoose.Schema(
  {
    totalSpend: { type: Number, default: 0, min: 0 },
    totalOrders: { type: Number, default: 0, min: 0 },
    totalKg: { type: Number, default: 0, min: 0 },
    lastOrderAt: { type: Date, default: null }
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    phoneE164: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      index: true
    },
    firstName: { type: String, trim: true, default: null },
    lastName: { type: String, trim: true, default: null },
    notes: { type: String, trim: true, default: null },
    stats: { type: customerStatsSchema, default: () => ({}) }
  },
  { timestamps: true }
);

// Clean JSON output
customerSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model("Customer", customerSchema);