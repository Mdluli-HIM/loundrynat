const { ZodError } = require("zod");

function validateBody(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid request body",
          details: err.flatten()
        });
      }
      next(err);
    }
  };
}

module.exports = { validateBody };