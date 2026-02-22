require("dotenv").config();
const mongoose = require("mongoose");
const { connectDB } = require("../config/db");

const OutboxEvent = require("../models/OutboxEvent");
const Order = require("../models/Order");
const Customer = require("../models/Customer");
const Notification = require("../models/Notification");

const { decryptString } = require("../utils/cryptoBox");
const { sendSms } = require("../services/notificationProvider");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function backoffMs(attempts) {
  // 1s, 2s, 4s, 8s, ... max 60s
  const ms = Math.min(60_000, 1000 * Math.pow(2, Math.max(0, attempts)));
  return ms;
}

function buildMessage(type, { orderNumber, totalAmount, pickupCode }) {
  const wa = process.env.WHATSAPP_SUPPORT_LINK || "";
  if (type === "ORDER_CREATED") {
    return `Laundry received ✅\nOrder: ${orderNumber}\nTotal: R${totalAmount}\nPickup code: ${pickupCode}\nStatus: Pending`;
  }
  if (type === "ORDER_READY") {
    return `Your laundry is ready ✅\nOrder: ${orderNumber}\nPickup code: ${pickupCode}\nSupport: ${wa}`;
  }
  if (type === "PICKUP_REMINDER") {
    return `Reminder: your laundry is ready.\nOrder: ${orderNumber}\nPickup code: ${pickupCode}\nSupport: ${wa}`;
  }
  return `Update for order ${orderNumber}`;
}

async function processEvent(evt) {
  // Load order with encrypted pickup code fields
  const order = await Order.findById(evt.aggregateId).select(
    "+pickupCodeEnc +pickupCodeEncIv +pickupCodeEncTag",
  );

  if (!order) throw new Error("Order not found for outbox event");

  const customer = await Customer.findById(order.customerId);
  if (!customer) throw new Error("Customer not found for outbox event");

  const pickupCode = decryptString({
    ciphertextB64: order.pickupCodeEnc,
    ivB64: order.pickupCodeEncIv,
    tagB64: order.pickupCodeEncTag,
  });

  const message = buildMessage(evt.type, {
    orderNumber: order.orderNumber,
    totalAmount: order.totalAmount,
    pickupCode,
  });

  // Create notification record first (audit)
  const notif = await Notification.create({
    orderId: order.id,
    customerId: customer.id,
    type: evt.type,
    channel: "SMS",
    to: customer.phoneE164,
    message,
    provider: process.env.SMS_PROVIDER || "console",
    status: "QUEUED",
  });

  try {
    const statusCallbackUrl = process.env.PUBLIC_BASE_URL
      ? `${process.env.PUBLIC_BASE_URL}/v1/twilio/status-callback`
      : null;

    const result = await sendSms({ to: customer.phoneE164, message, statusCallbackUrl });

    notif.status = "SENT";
    notif.provider = result.provider || notif.provider;
    notif.providerMessageId = result.providerMessageId || null;
    notif.providerStatus = result.providerStatus || null;
    await notif.save();
  } catch (err) {
    notif.status = "FAILED";
    notif.error = String(err.message || err);
    await notif.save();
    throw err;
  }
}

async function lockNextEvent(lockToken) {
  const now = new Date();
  return OutboxEvent.findOneAndUpdate(
    {
      status: { $in: ["PENDING", "FAILED"] },
      nextAttemptAt: { $lte: now },
      $or: [
        { lockedAt: null },
        { lockedAt: { $lte: new Date(now.getTime() - 5 * 60 * 1000) } },
      ],
    },
    {
      $set: { status: "PROCESSING", lockedAt: now, lockToken, lastError: null },
    },
    { new: true, sort: { nextAttemptAt: 1, createdAt: 1 } },
  );
}

async function markProcessed(evt) {
  evt.status = "PROCESSED";
  evt.processedAt = new Date();
  evt.lockedAt = null;
  evt.lockToken = null;
  await evt.save();
}

async function markFailed(evt, err) {
  evt.status = "FAILED";
  evt.attempts = (evt.attempts || 0) + 1;
  evt.lastError = String(err?.message || err);
  evt.lockedAt = null;
  evt.lockToken = null;
  evt.nextAttemptAt = new Date(Date.now() + backoffMs(evt.attempts));
  await evt.save();
}

async function main() {
  const lockToken = `worker-${process.pid}-${Date.now()}`;
  const pollMs = parseInt(process.env.OUTBOX_POLL_INTERVAL_MS || "1500", 10);
  const batchSize = parseInt(process.env.OUTBOX_BATCH_SIZE || "5", 10);

  await connectDB(process.env.MONGO_URI);

  console.log("🟣 Outbox worker started:", { pollMs, batchSize });

  while (true) {
    let processed = 0;

    for (let i = 0; i < batchSize; i++) {
      const evt = await lockNextEvent(lockToken);
      if (!evt) break;

      try {
        await processEvent(evt);
        await markProcessed(evt);
        processed++;
      } catch (err) {
        await markFailed(evt, err);
        processed++;
      }
    }

    if (processed === 0) await sleep(pollMs);
  }
}

main().catch((err) => {
  console.error("❌ Outbox worker crashed:", err);
  process.exit(1);
});
