const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const { listNotifications } = require("../controllers/notificationController");

router.use(requireRole("OWNER", "MANAGER"));
router.get("/", listNotifications);

module.exports = router;
