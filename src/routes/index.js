const router = require("express").Router();

const authRoutes = require("./auth");
const twilioRoutes = require("./twilio");

const customers = require("./customers");
const services = require("./services");
const pricing = require("./pricing");
const orders = require("./orders");
const reports = require("./reports");
const notifications = require("./notifications");
const staff = require("./staff");

const { requireAuth } = require("../middleware/auth");
const auditLogs = require("./auditLogs");

// Public
router.get("/", (req, res) => res.json({ ok: true, version: "v1" }));
router.use("/auth", authRoutes);
router.use("/twilio", twilioRoutes);

// Everything below requires auth
router.use(requireAuth);

router.use("/staff", staff);
router.use("/customers", customers);
router.use("/services", services);
router.use("/pricing", pricing);
router.use("/orders", orders);
router.use("/reports", reports);
router.use("/notifications", notifications);
router.use("/audit-logs", auditLogs);

module.exports = router;
