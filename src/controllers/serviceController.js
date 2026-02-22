const mongoose = require("mongoose");
const { z } = require("zod");
const Service = require("../models/Service");

const pricingModelSchema = z.enum(["PER_KG", "PER_ITEM", "FLAT"]);

const createServiceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  pricingModel: pricingModelSchema,
  basePrice: z.number().min(0),
  modifiers: z.record(z.string(), z.unknown()).optional().nullable(),
  active: z.boolean().optional()
});

const updateServiceSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  basePrice: z.number().min(0).optional(),
  modifiers: z.record(z.string(), z.unknown()).optional().nullable(),
  active: z.boolean().optional()
});

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

async function listServices(req, res, next) {
  try {
    const includeInactive = String(req.query.includeInactive || "false") === "true";
    const filter = includeInactive ? {} : { active: true };

    const items = await Service.find(filter).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    next(err);
  }
}

async function createService(req, res, next) {
  try {
    const data = createServiceSchema.parse(req.body);

    try {
      const created = await Service.create({
        ...data,
        modifiers: data.modifiers ?? null,
        active: data.active ?? true
      });
      return res.status(201).json(created);
    } catch (err) {
      if (err && err.code === 11000) {
        return res.status(409).json({
          code: "CONFLICT",
          message: "Service already exists (duplicate key)"
        });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function getService(req, res, next) {
  try {
    const { serviceId } = req.params;

    if (!isValidObjectId(serviceId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Service not found" });
    }

    const service = await Service.findById(serviceId);
    if (!service) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Service not found" });
    }

    res.json(service);
  } catch (err) {
    next(err);
  }
}

async function updateService(req, res, next) {
  try {
    const { serviceId } = req.params;

    if (!isValidObjectId(serviceId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Service not found" });
    }

    const patch = updateServiceSchema.parse(req.body);

    const updated = await Service.findByIdAndUpdate(
      serviceId,
      { $set: patch },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Service not found" });
    }

    res.json(updated);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listServices,
  createService,
  getService,
  updateService
};