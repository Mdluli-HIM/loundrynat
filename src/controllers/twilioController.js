const twilio = require("twilio");
const Notification = require("../models/Notification");

function mapTwilioStatus(s) {
  const status = String(s || "").toLowerCase();
  // common Twilio statuses include queued, sent, delivered, undelivered, failed, accepted :contentReference[oaicite:4]{index=4}
  if (status === "delivered") return "DELIVERED";
  if (status === "undelivered") return "UNDELIVERED";
  if (status === "failed") return "FAILED";
  if (["queued", "sending", "sent", "accepted"].includes(status)) return "SENT";
  return "SENT";
}

async function twilioStatusCallback(req, res, next) {
  try {
    const signature =
      req.header("X-Twilio-Signature") || req.header("x-twilio-signature");
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!signature || !authToken) {
      return res.status(400).send("Missing signature or auth token");
    }

    // Twilio recommends validating X-Twilio-Signature using the SDK :contentReference[oaicite:5]{index=5}
    const baseUrl = process.env.PUBLIC_BASE_URL;
    const fullUrl = baseUrl
      ? `${baseUrl}${req.originalUrl}`
      : `${req.protocol}://${req.get("host")}${req.originalUrl}`;

    const valid = twilio.validateRequest(
      authToken,
      signature,
      fullUrl,
      req.body,
    );
    if (!valid) return res.status(403).send("Invalid Twilio signature");

    const messageSid = req.body.MessageSid;
    const messageStatus = req.body.MessageStatus; // Twilio includes this in callbacks :contentReference[oaicite:6]{index=6}
    const errorCode = req.body.ErrorCode;

    if (!messageSid) return res.status(200).send("ok");

    const notif = await Notification.findOne({
      provider: "twilio",
      providerMessageId: messageSid,
    });
    if (!notif) return res.status(200).send("ok"); // don't force retries

    notif.providerStatus =
      String(messageStatus || "").toLowerCase() || notif.providerStatus;
    notif.status = mapTwilioStatus(messageStatus);

    if (errorCode) notif.errorCode = String(errorCode);
    if (notif.status === "FAILED" || notif.status === "UNDELIVERED") {
      notif.error = notif.error || `Twilio errorCode=${errorCode || "unknown"}`;
    }

    await notif.save();
    return res.status(200).send("ok");
  } catch (err) {
    next(err);
  }
}

module.exports = { twilioStatusCallback };
