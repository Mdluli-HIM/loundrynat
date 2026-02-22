const router = require("express").Router({ mergeParams: true });
const { listOrderPayments, createOrderPayment } = require("../controllers/paymentController");

router.get("/", listOrderPayments);
router.post("/", createOrderPayment);

module.exports = router;