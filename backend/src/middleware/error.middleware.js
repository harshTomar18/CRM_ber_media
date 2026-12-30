const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');

function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`, null, 'NOT_FOUND'));
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || null;
  let code = err.code || null;

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier for field: ${err.path}`;
    code = 'INVALID_ID';
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyValue || {});
    message = fields.length
      ? `A record with this ${fields.join(', ')} already exists.`
      : 'Duplicate record already exists.';
    code = 'DUPLICATE_KEY';
  }

  // Mongoose schema validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    details = Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || 'Validation failed';
    code = 'VALIDATION_ERROR';
  }

  // Multer upload errors
  if (err.name === 'MulterError') {
    statusCode = 400;
    message = err.message;
    code = 'UPLOAD_ERROR';
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired authentication token';
    code = 'UNAUTHORIZED';
  }

  if (statusCode >= 500 && env.isProd) {
    message = 'Internal server error';
    details = null;
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error('[ERROR]', err.message);
  }

  res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(details ? { details } : {}),
  });
}

module.exports = { notFoundHandler, errorHandler };
