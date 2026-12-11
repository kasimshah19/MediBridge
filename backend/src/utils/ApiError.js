/**
 * Custom API error class with HTTP status code support.
 * Used with the central error handler for consistent error responses.
 */
class ApiError extends Error {
  constructor(statusCode, message, errors = [], stack = '', reason = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.success = false;
    if (reason) {
      this.reason = reason;
    }

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export default ApiError;

