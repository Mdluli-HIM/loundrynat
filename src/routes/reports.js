const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const {
  dailySummary,
  outstandingBalances,
  customerLeaderboard,
} = require("../controllers/reportController");

router.use(requireRole("OWNER", "MANAGER"));
router.get("/daily-summary", dailySummary);
router.get("/outstanding-balances", outstandingBalances);
router.get("/customer-leaderboard", customerLeaderboard);

module.exports = router;
