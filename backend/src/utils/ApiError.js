import { resolveErrorCode } from '../config/errorCodes.js';

/**
 * Custom API error class with HTTP status code and stable machine error code support.
 * Used with the central error handler for consistent error responses.
 */
class ApiError extends Error {
  constructor(statusCode, message, errors = [], stack = '', reason = null, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.success = false;
    if (reason) {
      this.reason = reason;
    }
    this.code = code || resolveErrorCode({ statusCode, message, reason });

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export default ApiError;

