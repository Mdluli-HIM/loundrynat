const AuditLog = require("../models/AuditLog");

async function listAuditLogs(req, res, next) {
  try {
    const page = Math.max(parseInt(req.query.page || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(req.query.pageSize || "25", 10), 1),
      200,
    );

    const filter = {};
    if (req.query.action) filter.action = String(req.query.action);
    if (req.query.resourceType)
      filter.resourceType = String(req.query.resourceType);
    if (req.query.resourceId) filter.resourceId = String(req.query.resourceId);
    if (req.query.actorStaffId)
      filter.actorStaffId = String(req.query.actorStaffId);
    if (req.query.requestId) filter.requestId = String(req.query.requestId);

    const [total, items] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize),
    ]);

    res.json({ page, pageSize, total, items });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAuditLogs };
