const Notification = require("../models/Notification");

async function listNotifications(req, res, next) {
  try {
    const page = Math.max(parseInt(req.query.page || "1", 10), 1);
    const pageSize = Math.min(
      Math.max(parseInt(req.query.pageSize || "25", 10), 1),
      200,
    );

    const filter = {};
    if (req.query.orderId) filter.orderId = req.query.orderId;
    if (req.query.customerId) filter.customerId = req.query.customerId;
    if (req.query.status) filter.status = String(req.query.status);

    const [total, items] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize),
    ]);

    res.json({ page, pageSize, total, items });
  } catch (err) {
    next(err);
  }
}

module.exports = { listNotifications };
