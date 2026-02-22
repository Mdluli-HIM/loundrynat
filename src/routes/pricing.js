const router = require("express").Router();
const { quotePrice } = require("../controllers/pricingController");

router.post("/quote", quotePrice);

module.exports = router;