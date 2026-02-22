const crypto = require("crypto");
const AuditLog = require("../models/AuditLog");

const SENSITIVE_KEYS = new Set([
  "pin",
  "pinHash",
  "password",
  "authToken",
  "token",
  "accessToken",
  "bootstrapKey",
  "TWILIO_AUTH_TOKEN",
  "twilioAuthToken",
]);

function truncate(str, max = 500) {
  const s = String(str);
  return s.length > max ? s.slice(0, max) + "…" : s;
}

function sanitize(value, depth = 0) {
  if (depth > 4) return "[MaxDepth]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") return truncate(value, 500);
  if (typeof value === "number" || typeof value === "boolean") return value;

  if (Array.isArray(value))
    return value.slice(0, 50).map((v) => sanitize(v, depth + 1));

  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k)) out[k] = "[REDACTED]";
      else out[k] = sanitize(v, depth + 1);
    }
    return out;
  }

  return String(value);
}

function defaultResourceTypeFromPath(path) {
  // /v1/orders/123/mark-ready -> ORDERS
  const parts = String(path).split("?")[0].split("/").filter(Boolean);
  const v1Index = parts.indexOf("v1");
  const resource = v1Index >= 0 ? parts[v1Index + 1] : parts[0];
  return resource ? resource.toUpperCase() : "UNKNOWN";
}

function isMutation(method) {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(method);
}

function auditMiddleware() {
  return (req, res, next) => {
    // requestId
    req.requestId = req.header("X-Request-Id") || crypto.randomUUID();
    res.setHeader("X-Request-Id", req.requestId);

    // event buffer
    req.audit = {
      events: [],
      add: (evt) => {
        req.audit.events.push({
          action: evt.action,
          resourceType: evt.resourceType,
          resourceId: evt.resourceId ?? null,
          metadata: evt.metadata ?? null,
        });
      },
    };

    res.on("finish", async () => {
      try {
        const actor = req.user
          ? {
              actorStaffId: req.user.id || null,
              actorRole: req.user.role || null,
              actorIdentifier: req.user.identifier || null,
            }
          : { actorStaffId: null, actorRole: null, actorIdentifier: null };

        const common = {
          requestId: req.requestId,
          ...actor,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          ip: req.ip,
          userAgent: req.get("user-agent") || null,
        };

        const docs = [];

        // If controller added structured events, store those
        for (const e of req.audit.events) {
          docs.push({
            ...common,
            action: e.action,
            resourceType: e.resourceType,
            resourceId: e.resourceId,
            metadata: e.metadata ? sanitize(e.metadata) : null,
          });
        }

        // Fallback: log generic mutation if nothing was added
        if (docs.length === 0 && isMutation(req.method)) {
          const includeBody =
            String(process.env.AUDIT_INCLUDE_BODY || "false") === "true";
          docs.push({
            ...common,
            action: `HTTP_${req.method}`,
            resourceType: defaultResourceTypeFromPath(req.originalUrl),
            resourceId:
              req.params?.id ||
              req.params?.orderId ||
              req.params?.customerId ||
              null,
            metadata: sanitize({
              params: req.params,
              query: req.query,
              ...(includeBody ? { body: req.body } : {}),
            }),
          });
        }

        if (docs.length > 0) {
          await AuditLog.insertMany(docs, { ordered: false });
        }
      } catch (err) {
        // Never break responses because audit insert failed
        console.error("⚠️ Audit logging failed:", err.message);
      }
    });

    next();
  };
}

module.exports = { auditMiddleware };
