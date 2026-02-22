const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const orderPayments = require("./orderPayments");
const {
  listOrders,
  createOrder,
  getOrder,
  updateOrder,
  startProcessing,
  markReady,
  collectOrder,
  cancelOrder,
} = require("../controllers/orderController");

router.get(
  "/",
  requireRole("OWNER", "MANAGER", "COUNTER", "WORKER"),
  listOrders,
);
router.post("/", requireRole("OWNER", "MANAGER", "COUNTER"), createOrder);

router.get(
  "/:orderId",
  requireRole("OWNER", "MANAGER", "COUNTER", "WORKER"),
  getOrder,
);
router.patch(
  "/:orderId",
  requireRole("OWNER", "MANAGER", "COUNTER"),
  updateOrder,
);

router.post(
  "/:orderId/start-processing",
  requireRole("OWNER", "MANAGER", "WORKER"),
  startProcessing,
);
router.post(
  "/:orderId/mark-ready",
  requireRole("OWNER", "MANAGER", "WORKER"),
  markReady,
);
router.post(
  "/:orderId/collect",
  requireRole("OWNER", "MANAGER", "COUNTER"),
  collectOrder,
);
router.post("/:orderId/cancel", requireRole("OWNER", "MANAGER"), cancelOrder);

// payments: counter+ typically
router.use(
  "/:orderId/payments",
  requireRole("OWNER", "MANAGER", "COUNTER"),
  orderPayments,
);

module.exports = router;
