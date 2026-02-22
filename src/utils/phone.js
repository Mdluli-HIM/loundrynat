function normalizePhoneE164(input) {
    if (typeof input !== "string") return input;
  
    let s = input.trim();
  
    // Remove spaces, hyphens, parentheses
    s = s.replace(/[\s\-()]/g, "");
  
    // Convert 00 prefix to +
    if (s.startsWith("00")) s = "+" + s.slice(2);
  
    return s;
  }
  
  module.exports = { normalizePhoneE164 };