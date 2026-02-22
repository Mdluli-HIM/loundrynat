const crypto = require("crypto");

function getKey() {
  const b64 = process.env.NOTIF_ENC_KEY_BASE64;
  if (!b64) throw new Error("Missing NOTIF_ENC_KEY_BASE64 in .env");

  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) throw new Error("NOTIF_ENC_KEY_BASE64 must decode to 32 bytes");
  return key;
}

function encryptString(plainText) {
  const key = getKey();
  const iv = crypto.randomBytes(12); // 96-bit nonce for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const ciphertext = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    ciphertextB64: ciphertext.toString("base64"),
    ivB64: iv.toString("base64"),
    tagB64: tag.toString("base64")
  };
}

function decryptString({ ciphertextB64, ivB64, tagB64 }) {
  const key = getKey();
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString("utf8");
}

module.exports = { encryptString, decryptString };