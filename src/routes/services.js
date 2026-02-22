const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const {
  listServices,
  createService,
  getService,
  updateService,
} = require("../controllers/serviceController");

router.get(
  "/",
  requireRole("OWNER", "MANAGER", "COUNTER", "WORKER"),
  listServices,
);
router.post("/", requireRole("OWNER", "MANAGER"), createService);
router.get(
  "/:serviceId",
  requireRole("OWNER", "MANAGER", "COUNTER", "WORKER"),
  getService,
);
router.patch("/:serviceId", requireRole("OWNER", "MANAGER"), updateService);

module.exports = router;
