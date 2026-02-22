const OutboxEvent = require("../models/OutboxEvent");

async function enqueueOrderEvent(type, orderId, payload = null) {
  const dedupeKey = `${type}:${String(orderId)}`;

  try {
    await OutboxEvent.create({
      type,
      dedupeKey,
      aggregateType: "ORDER",
      aggregateId: orderId,
      status: "PENDING",
      nextAttemptAt: new Date(),
      payload,
    });
    return { enqueued: true, dedupeKey };
  } catch (err) {
    // Duplicate dedupeKey = already enqueued (idempotent)
    if (err && err.code === 11000) return { enqueued: false, dedupeKey };
    throw err;
  }
}

module.exports = { enqueueOrderEvent };
