const mongoose = require("mongoose");

const ROLES = ["OWNER", "MANAGER", "COUNTER", "WORKER"];

const staffSchema = new mongoose.Schema(
  {
    identifier: { type: String, required: true, trim: true, unique: true, index: true }, // username/email/phone
    name: { type: String, required: true, trim: true, maxlength: 120 },
    role: { type: String, enum: ROLES, required: true, default: "COUNTER" },
    pinHash: { type: String, required: true, select: false },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

staffSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    delete ret.pinHash;
    return ret;
  }
});

module.exports = mongoose.model("Staff", staffSchema);