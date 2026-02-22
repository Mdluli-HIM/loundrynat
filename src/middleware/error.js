function notFound(req, res, next) {
    res.status(404).json({
      code: "NOT_FOUND",
      message: `Route not found: ${req.method} ${req.originalUrl}`
    });
  }
  
  function errorHandler(err, req, res, next) {
    const status = err.statusCode || 500;
  
    res.status(status).json({
      code: err.code || "INTERNAL_SERVER_ERROR",
      message: err.message || "Something went wrong",
      details: err.details || undefined
    });
  }
  
  module.exports = { notFound, errorHandler };