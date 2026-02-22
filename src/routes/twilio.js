const router = require("express").Router();
const express = require("express");
const { twilioStatusCallback } = require("../controllers/twilioController");

// Twilio sends application/x-www-form-urlencoded by default
router.post(
  "/status-callback",
  express.urlencoded({ extended: false }),
  twilioStatusCallback,
);

module.exports = router;
