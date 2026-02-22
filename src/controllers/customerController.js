const mongoose = require("mongoose");
const { z } = require("zod");
const Customer = require("../models/Customer");
const { normalizePhoneE164 } = require("../utils/phone");

const phoneE164Schema = z
  .string()
  .min(6)
  .max(20)
  .transform((v) => normalizePhoneE164(v))
  .refine((v) => /^\+\d{8,15}$/.test(v), {
    message: "phoneE164 must be valid E.164 format e.g. +27710000000"
  });

const createCustomerSchema = z.object({
  phoneE164: phoneE164Schema,
  firstName: z.string().trim().min(1).max(80).optional().nullable(),
  lastName: z.string().trim().min(1).max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable()
});

const updateCustomerSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional().nullable(),
  lastName: z.string().trim().min(1).max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable()
});

const lookupOrCreateSchema = z.object({
  phoneE164: phoneE164Schema,
  firstName: z.string().trim().min(1).max(80).optional().nullable(),
  lastName: z.string().trim().min(1).max(80).optional().nullable()
});

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

async function listCustomers(req, res, next) {
  try {
    const page = Math.max(parseInt(req.query.page || "1", 10), 1);
    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize || "25", 10), 1), 200);

    const phone = req.query.phone ? normalizePhoneE164(req.query.phone) : null;
    const q = req.query.q ? String(req.query.q).trim() : null;

    const filter = {};

    if (phone) {
      filter.phoneE164 = phone;
    }

    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ firstName: rx }, { lastName: rx }, { phoneE164: rx }];
    }

    const [total, items] = await Promise.all([
      Customer.countDocuments(filter),
      Customer.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
    ]);

    res.json({ page, pageSize, total, items });
  } catch (err) {
    next(err);
  }
}

async function createCustomer(req, res, next) {
  try {
    const data = createCustomerSchema.parse(req.body);

    try {
      const customer = await Customer.create(data);
      return res.status(201).json(customer);
    } catch (err) {
      // Duplicate phone number
      if (err && err.code === 11000) {
        return res.status(409).json({
          code: "CONFLICT",
          message: "Customer with this phoneE164 already exists"
        });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function lookupOrCreateCustomer(req, res, next) {
  try {
    const data = lookupOrCreateSchema.parse(req.body);

    const existing = await Customer.findOne({ phoneE164: data.phoneE164 });
    if (existing) return res.json({ created: false, customer: existing });

    // Race-safe create: if duplicate occurs, fetch and return
    try {
      const createdCustomer = await Customer.create({
        phoneE164: data.phoneE164,
        firstName: data.firstName ?? null,
        lastName: data.lastName ?? null
      });

      return res.json({ created: true, customer: createdCustomer });
    } catch (err) {
      if (err && err.code === 11000) {
        const found = await Customer.findOne({ phoneE164: data.phoneE164 });
        return res.json({ created: false, customer: found });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function getCustomer(req, res, next) {
  try {
    const { customerId } = req.params;

    if (!isValidObjectId(customerId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
    }

    res.json(customer);
  } catch (err) {
    next(err);
  }
}

async function updateCustomer(req, res, next) {
  try {
    const { customerId } = req.params;

    if (!isValidObjectId(customerId)) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
    }

    const patch = updateCustomerSchema.parse(req.body);

    const customer = await Customer.findByIdAndUpdate(
      customerId,
      { $set: patch },
      { new: true, runValidators: true }
    );

    if (!customer) {
      return res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
    }

    res.json(customer);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCustomers,
  createCustomer,
  lookupOrCreateCustomer,
  getCustomer,
  updateCustomer
};
