function pad(n, width) {
  const s = String(n);
  return s.length >= width ? s : "0".repeat(width - s.length) + s;
}

function generateOrderNumber(prefix = "LND") {
  const now = new Date();
  const y = now.getFullYear();
  const m = pad(now.getMonth() + 1, 2);
  const d = pad(now.getDate(), 2);

  // 6-digit random suffix (good enough for v1)
  const suffix = pad(Math.floor(Math.random() * 1_000_000), 6);

  return `${prefix}-${y}${m}${d}-${suffix}`;
}

module.exports = { generateOrderNumber };
