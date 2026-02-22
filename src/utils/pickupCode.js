const crypto = require("crypto");

function generatePickupCode() {
  // 6-digit numeric code
  return String(Math.floor(100000 + Math.random() * 900000));
}

function hashPickupCode(code, salt) {
  const pepper = process.env.PICKUP_CODE_PEPPER || "";
  return crypto
    .createHash("sha256")
    .update(`${salt}:${code}:${pepper}`)
    .digest("hex");
}

function verifyPickupCode(code, salt, hash) {
  const computed = hashPickupCode(code, salt);
  // timing-safe compare
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function randomSalt() {
  return crypto.randomBytes(16).toString("hex");
}

module.exports = {
  generatePickupCode,
  randomSalt,
  hashPickupCode,
  verifyPickupCode,
};
