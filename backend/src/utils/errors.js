// backend/src/utils/errors.js
// ---------------------------------------------------------------------------
// Consistent application error type + a global error handler.
// AppError carries an HTTP status code and a stable machine-readable `code`
// so the frontend (and future admin UI) can react predictably.
// ---------------------------------------------------------------------------

import { config } from '../config/env.js';

export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'error', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export const badRequest = (message, code = 'bad_request', details = null) =>
  new AppError(message, 400, code, details);

export const unauthorized = (message = 'Authentication required.', code = 'unauthorized') =>
  new AppError(message, 401, code);

export const forbidden = (message = 'You do not have permission to perform this action.', code = 'forbidden') =>
  new AppError(message, 403, code);

export const notFound = (message = 'Resource not found.', code = 'not_found') =>
  new AppError(message, 404, code);

export const conflict = (message, code = 'conflict', details = null) =>
  new AppError(message, 409, code, details);

// Wraps an async route handler so thrown errors reach the global handler
// without repetitive try/catch blocks.
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Centralized error -> JSON response. Never leaks stack traces or internal
// implementation details in production.
export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError && !err.isOperational) {
    // Unexpected error — log server-side only.
    console.error('[error]', err);
  }

  const body = {
    error: {
      status: statusCode,
      code: err.code || (isServerError ? 'internal_error' : 'error'),
      message:
        isServerError && config.isProduction
          ? 'An unexpected error occurred. Please try again later.'
          : err.message,
    },
  };
  if (err.details && !isServerError) body.error.details = err.details;

  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
