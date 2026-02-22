const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    requestId: { type: String, index: true },

    actorStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
      index: true,
    },
    actorRole: { type: String, default: null },
    actorIdentifier: { type: String, default: null },

    action: { type: String, required: true, index: true }, // e.g. ORDER_CREATE
    resourceType: { type: String, required: true, index: true }, // e.g. ORDER
    resourceId: { type: String, default: null, index: true }, // string to support any id

    method: { type: String, required: true },
    path: { type: String, required: true },

    statusCode: { type: Number, required: true, index: true },

    ip: { type: String, default: null },
    userAgent: { type: String, default: null },

    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

auditLogSchema.index({ createdAt: -1 });

auditLogSchema.set("toJSON", {
  transform: function (doc, ret) {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model("AuditLog", auditLogSchema);
