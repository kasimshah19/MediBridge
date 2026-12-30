import ApiError from '../utils/ApiError.js';
import env from '../config/env.js';
import { resolveErrorCode } from '../config/errorCodes.js';
import { captureExceptionSafe, normalizeRoutePattern } from '../config/monitoring.js';

/**
 * Handler for requests that don't match any route.
 */
export const notFound = (req, res, next) => {
  const error = new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`);
  next(error);
};

/**
 * Central error handler middleware.
 * Returns consistent JSON error responses and hides stack traces in production.
 */
export const errorHandler = (err, req, res, _next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    statusCode = 400;
    const messages = Object.values(err.errors).map((e) => e.message);
    message = messages.join(', ');
  }

  // Handle Mongoose duplicate key errors
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue).join(', ');
    message = `Duplicate value for: ${field}`;
  }

  // Handle Mongoose cast errors (invalid ObjectId etc.)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token has expired';
  }

  const errorCode = resolveErrorCode({
    err,
    statusCode,
    message,
    reason: err.reason || null,
  });

  if (statusCode >= 500) {
    captureExceptionSafe(err, {
      statusCode,
      requestId: req.id || null,
      route: normalizeRoutePattern(req),
      module: err.module || 'http-api',
      method: req.method || null,
      errorCode,
      user: req.user || null,
    });
  }

  const isProd = env.NODE_ENV === 'production';
  const safeMessage =
    isProd && statusCode >= 500
      ? `An unexpected server error occurred.${req.id ? ` Request ID: ${req.id}` : ''}`
      : message;

  const resolvedErrors =
    Array.isArray(err.errors) && err.errors.length > 0
      ? err.errors.map((e) =>
          e && typeof e === 'object' ? { ...e, code: e.code || errorCode } : { code: errorCode, message: String(e) }
        )
      : err.errors || [];

  res.status(statusCode).json({
    success: false,
    code: errorCode,
    error: {
      code: errorCode,
      message: safeMessage,
    },
    message: safeMessage,
    ...(err.reason ? { reason: err.reason } : {}),
    requestId: req.id || undefined,
    errors: resolvedErrors,
    ...(env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

