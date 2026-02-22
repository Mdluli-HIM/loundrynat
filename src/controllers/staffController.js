const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { z } = require("zod");
const Staff = require("../models/Staff");

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

const createStaffSchema = z.object({
  identifier: z.string().trim().min(3).max(120),
  name: z.string().trim().min(1).max(120),
  role: z.enum(["OWNER", "MANAGER", "COUNTER", "WORKER"]),
  pin: z.string().trim().min(4).max(32),
  active: z.boolean().optional(),
});

const updateStaffSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(["OWNER", "MANAGER", "COUNTER", "WORKER"]).optional(),
  active: z.boolean().optional(),
});

const setPinSchema = z.object({
  pin: z.string().trim().min(4).max(32),
});

async function listStaff(req, res, next) {
  try {
    const items = await Staff.find({}).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    next(err);
  }
}

async function createStaff(req, res, next) {
  try {
    const body = createStaffSchema.parse(req.body);
    const pinHash = await bcrypt.hash(body.pin, 12);

    try {
      const staff = await Staff.create({
        identifier: body.identifier,
        name: body.name,
        role: body.role,
        pinHash,
        active: body.active ?? true,
      });
      req.audit.add({ action: "STAFF_CREATE", resourceType: "STAFF", resourceId: staff.id, metadata: { identifier: staff.identifier, role: staff.role } });
      res.status(201).json(staff);
    } catch (err) {
      if (err && err.code === 11000) {
        return res
          .status(409)
          .json({ code: "CONFLICT", message: "identifier already exists" });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function updateStaff(req, res, next) {
  try {
    const { staffId } = req.params;
    if (!isValidObjectId(staffId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Staff not found" });

    const patch = updateStaffSchema.parse(req.body);

    const updated = await Staff.findByIdAndUpdate(
      staffId,
      { $set: patch },
      { new: true, runValidators: true },
    );
    if (!updated)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Staff not found" });

    req.audit.add({ action: "STAFF_UPDATE", resourceType: "STAFF", resourceId: updated.id, metadata: patch });

    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function setStaffPin(req, res, next) {
  try {
    const { staffId } = req.params;
    if (!isValidObjectId(staffId))
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Staff not found" });

    const body = setPinSchema.parse(req.body);
    const pinHash = await bcrypt.hash(body.pin, 12);

    const updated = await Staff.findByIdAndUpdate(
      staffId,
      { $set: { pinHash } },
      { new: true, runValidators: true },
    );

    if (!updated)
      return res
        .status(404)
        .json({ code: "NOT_FOUND", message: "Staff not found" });

    req.audit.add({ action: "STAFF_SET_PIN", resourceType: "STAFF", resourceId: staffId });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { listStaff, createStaff, updateStaff, setStaffPin };
