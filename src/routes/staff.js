const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const {
  listStaff,
  createStaff,
  updateStaff,
  setStaffPin,
} = require("../controllers/staffController");

// Only OWNER/MANAGER can manage staff
router.use(requireRole("OWNER", "MANAGER"));

router.get("/", listStaff);
router.post("/", createStaff);
router.patch("/:staffId", updateStaff);
router.post("/:staffId/set-pin", setStaffPin);

module.exports = router;
