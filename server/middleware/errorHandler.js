// Centralized error handling middleware
export const errorHandler = (err, req, res, next) => {
  const statusCode =
    res.statusCode !== 200
      ? res.statusCode
      : err.statusCode || err.status || 500;

  console.error(`[Error] ${req.method} ${req.url}:`, err.message);

  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};

// Handle 404 Not Found routes
export const notFoundHandler = (req, res, next) => {
  const error = new Error(`Route Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};
