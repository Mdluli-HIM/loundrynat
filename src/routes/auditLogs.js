const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const { listAuditLogs } = require("../controllers/auditController");

router.use(requireRole("OWNER", "MANAGER"));
router.get("/", listAuditLogs);

module.exports = router;
