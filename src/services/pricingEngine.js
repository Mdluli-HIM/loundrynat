const { round2 } = require("../utils/money");

/**
 * Supported modifiers (optional, safe defaults):
 * - surchargeAmount: number (adds to total)
 * - discountAmount: number (subtracts from total)
 * - discountPercent: number 0-100 (percent off after base + surcharge)
 */
function applyModifiers({ subtotal, modifiers }) {
  const breakdown = [];
  let running = subtotal;

  const surchargeAmount =
    modifiers && typeof modifiers.surchargeAmount === "number"
      ? modifiers.surchargeAmount
      : 0;

  if (surchargeAmount > 0) {
    breakdown.push({ label: "Surcharge", amount: round2(surchargeAmount) });
    running += surchargeAmount;
  }

  const discountPercent =
    modifiers && typeof modifiers.discountPercent === "number"
      ? modifiers.discountPercent
      : 0;

  if (discountPercent > 0) {
    const pct = Math.min(Math.max(discountPercent, 0), 100);
    const discount = (running * pct) / 100;
    breakdown.push({ label: `Discount (${pct}%)`, amount: round2(-discount) });
    running -= discount;
  }

  const discountAmount =
    modifiers && typeof modifiers.discountAmount === "number"
      ? modifiers.discountAmount
      : 0;

  if (discountAmount > 0) {
    breakdown.push({ label: "Discount", amount: round2(-discountAmount) });
    running -= discountAmount;
  }

  running = Math.max(0, running);

  return { total: round2(running), modifierBreakdown: breakdown };
}

/**
 * Compute a deterministic quote given a Service and input.
 * Throws Error with message that can be mapped to 400.
 */
function computeQuote(service, { weightKg = null, itemCount = null, modifiers = null }) {
  const pricingModel = service.pricingModel;
  const basePrice = Number(service.basePrice);

  // Validate required fields based on pricing model
  if (pricingModel === "PER_KG") {
    if (typeof weightKg !== "number" || weightKg <= 0) {
      const e = new Error("weightKg is required and must be > 0 for PER_KG services");
      e.code = "VALIDATION_ERROR";
      throw e;
    }
  }

  if (pricingModel === "PER_ITEM") {
    if (typeof itemCount !== "number" || itemCount <= 0) {
      const e = new Error("itemCount is required and must be > 0 for PER_ITEM services");
      e.code = "VALIDATION_ERROR";
      throw e;
    }
  }

  const breakdown = [];
  let subtotal = 0;

  if (pricingModel === "PER_KG") {
    const line = round2(basePrice * weightKg);
    breakdown.push({
      label: `Base (${round2(weightKg)} kg × ${round2(basePrice)})`,
      amount: line
    });
    subtotal = line;
  } else if (pricingModel === "PER_ITEM") {
    const line = round2(basePrice * itemCount);
    breakdown.push({
      label: `Base (${itemCount} items × ${round2(basePrice)})`,
      amount: line
    });
    subtotal = line;
  } else if (pricingModel === "FLAT") {
    breakdown.push({ label: "Base (flat)", amount: round2(basePrice) });
    subtotal = round2(basePrice);
  } else {
    const e = new Error("Unknown pricing model");
    e.code = "INTERNAL_SERVER_ERROR";
    throw e;
  }

  const { total, modifierBreakdown } = applyModifiers({ subtotal, modifiers });
  breakdown.push(...modifierBreakdown);

  const currency = "ZAR";

  const pricingSnapshot = {
    computedAt: new Date().toISOString(),
    currency,
    service: {
      id: String(service.id),
      name: service.name,
      pricingModel,
      basePrice: round2(basePrice)
    },
    input: {
      weightKg: weightKg !== null ? round2(weightKg) : null,
      itemCount: itemCount !== null ? itemCount : null,
      modifiers
    },
    breakdown,
    total
  };

  return { total, currency, breakdown, pricingSnapshot };
}

module.exports = { computeQuote };