const { z } = require("zod");
const Service = require("../models/Service");
const { computeQuote } = require("../services/pricingEngine");

const quoteSchema = z.object({
  serviceId: z.string().min(1),
  weightKg: z.number().min(0).optional().nullable(),
  itemCount: z.number().int().min(0).optional().nullable(),
  modifiers: z.record(z.string(), z.unknown()).optional().nullable(),
});

async function quotePrice(req, res, next) {
  try {
    const input = quoteSchema.parse(req.body);

    const service = await Service.findById(input.serviceId);
    if (!service || !service.active) {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "Service not found or inactive",
      });
    }

    const result = computeQuote(service, {
      weightKg: input.weightKg ?? null,
      itemCount: input.itemCount ?? null,
      modifiers: input.modifiers ?? null,
    });

    return res.json(result);
  } catch (err) {
    if (err.code === "VALIDATION_ERROR") {
      return res
        .status(400)
        .json({ code: "VALIDATION_ERROR", message: err.message });
    }
    next(err);
  }
}

module.exports = { quotePrice };
