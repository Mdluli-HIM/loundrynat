const router = require("express").Router();
const { requireRole } = require("../middleware/auth");
const {
  listCustomers,
  createCustomer,
  lookupOrCreateCustomer,
  getCustomer,
  updateCustomer,
} = require("../controllers/customerController");

router.use(requireRole("OWNER", "MANAGER", "COUNTER"));

router.get("/", listCustomers);
router.post("/", createCustomer);
router.post("/lookup-or-create", lookupOrCreateCustomer);
router.get("/:customerId", getCustomer);
router.patch("/:customerId", updateCustomer);

module.exports = router;
