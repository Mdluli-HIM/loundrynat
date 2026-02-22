const twilio = require("twilio");

let cachedClient = null;

function getTwilioClient() {
  if (cachedClient) return cachedClient;

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    throw new Error("Missing TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN");
  }

  cachedClient = twilio(accountSid, authToken);
  return cachedClient;
}

async function sendSms({ to, message, statusCallbackUrl = null }) {
  const provider = process.env.SMS_PROVIDER || "console";

  if (provider === "console") {
    console.log("\n📨 [SMS:console]");
    console.log("TO:", to);
    console.log("MSG:", message);
    console.log("----\n");
    return {
      provider: "console",
      providerMessageId: null,
      providerStatus: "sent",
    };
  }

  if (provider === "twilio") {
    const client = getTwilioClient();

    const from = process.env.TWILIO_FROM_NUMBER || null;
    const messagingServiceSid =
      process.env.TWILIO_MESSAGING_SERVICE_SID || null;

    if (!from && !messagingServiceSid) {
      throw new Error(
        "Provide TWILIO_FROM_NUMBER or TWILIO_MESSAGING_SERVICE_SID",
      );
    }

    const payload = {
      to,
      body: message,
    };

    if (messagingServiceSid) payload.messagingServiceSid = messagingServiceSid;
    else payload.from = from;

    // Twilio will POST status updates to this URL when message status changes :contentReference[oaicite:2]{index=2}
    if (statusCallbackUrl) payload.statusCallback = statusCallbackUrl;

    const msg = await client.messages.create(payload);

    return {
      provider: "twilio",
      providerMessageId: msg.sid,
      providerStatus: msg.status, // queued/accepted/sent/etc :contentReference[oaicite:3]{index=3}
    };
  }

  throw new Error(`Unsupported SMS_PROVIDER: ${provider}`);
}

module.exports = { sendSms };
