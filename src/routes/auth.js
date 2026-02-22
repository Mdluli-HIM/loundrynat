const router = require("express").Router();
const { bootstrapOwner, login } = require("../controllers/authController");

router.post("/bootstrap", bootstrapOwner);
router.post("/login", login);

module.exports = router;
