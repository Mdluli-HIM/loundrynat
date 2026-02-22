const mongoose = require("mongoose");

const PRICING_MODELS = ["PER_KG", "PER_ITEM", "FLAT"];

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    pricingModel: { type: String, enum: PRICING_MODELS, required: true },
    basePrice: { type: Number, required: true, min: 0 },
    modifiers: {
      type: mongoose.Schema.Types.Mixed, // flexible JSON
      default: null
    },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

// Optional: prevent duplicates by name (uncomment if you want it)
// serviceSchema.index({ name: 1 }, { unique: true });

serviceSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model("Service", serviceSchema);