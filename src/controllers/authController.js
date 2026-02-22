const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const Staff = require("../models/Staff");

const bootstrapSchema = z.object({
  bootstrapKey: z.string().min(1),
  identifier: z.string().trim().min(3).max(120),
  name: z.string().trim().min(1).max(120),
  pin: z.string().trim().min(4).max(32),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  pin: z.string().trim().min(1),
});

function signToken(staff) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Missing JWT_SECRET");

  const expiresIn = process.env.JWT_EXPIRES_IN || "12h";

  return jwt.sign(
    {
      role: staff.role,
      name: staff.name,
      identifier: staff.identifier,
    },
    secret,
    { subject: String(staff.id), expiresIn },
  );
}

/**
 * One-time creation of first OWNER.
 * Allowed only if there are zero staff in DB and bootstrapKey matches.
 */
async function bootstrapOwner(req, res, next) {
  try {
    const body = bootstrapSchema.parse(req.body);

    if (body.bootstrapKey !== process.env.BOOTSTRAP_KEY) {
      return res
        .status(403)
        .json({ code: "FORBIDDEN", message: "Invalid bootstrap key" });
    }

    const count = await Staff.countDocuments();
    if (count > 0) {
      return res.status(409).json({
        code: "CONFLICT",
        message: "Bootstrap disabled (staff already exists)",
      });
    }

    const pinHash = await bcrypt.hash(body.pin, 12);

    const owner = await Staff.create({
      identifier: body.identifier,
      name: body.name,
      role: "OWNER",
      pinHash,
      active: true,
    });

    const accessToken = signToken(owner);

    res.status(201).json({
      accessToken,
      tokenType: "Bearer",
      expiresIn: process.env.JWT_EXPIRES_IN || "12h",
      staff: owner,
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const body = loginSchema.parse(req.body);

    const staff = await Staff.findOne({
      identifier: body.identifier,
      active: true,
    }).select("+pinHash");
    if (!staff) {
      return res
        .status(401)
        .json({ code: "UNAUTHORIZED", message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(body.pin, staff.pinHash);
    if (!ok) {
      return res
        .status(401)
        .json({ code: "UNAUTHORIZED", message: "Invalid credentials" });
    }

    const accessToken = signToken(staff);

    // remove pinHash from output
    const safeStaff = staff.toJSON();

    res.json({
      accessToken,
      tokenType: "Bearer",
      expiresIn: process.env.JWT_EXPIRES_IN || "12h",
      staff: safeStaff,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { bootstrapOwner, login };
