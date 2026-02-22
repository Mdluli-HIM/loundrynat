const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const routes = require("./routes");
const { notFound, errorHandler } = require("./middleware/error");
const { auditMiddleware } = require("./middleware/audit");

const app = express();

// Security + basics
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

// Basic rate limiting (can refine later per route)
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false
  })
);

// Routes
app.use("/v1", auditMiddleware(), routes);

// Health endpoint (simple ping)
app.get("/health", (req, res) => {
  res.json({ ok: true, service: "laundry-api", time: new Date().toISOString() });
});

// Errors
app.use(notFound);
app.use(errorHandler);

module.exports = app;