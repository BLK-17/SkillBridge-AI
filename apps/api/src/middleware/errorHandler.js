/**
 * Structured Error Classes & Centralized Error Handler
 * Pattern: QuizHub GlobalExceptionHandler → adapted for Express
 * 
 * Provides consistent JSON error envelope:
 * { success: false, error: { code, message, details }, requestId }
 */

import { randomUUID } from 'crypto';

// ── Typed Error Classes ──────────────────────────────────────

export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export class ValidationError extends AppError {
  constructor(message, details = null) {
    super(message, 422, 'VALIDATION_ERROR', details);
  }
}

export class NotFoundError extends AppError {
  constructor(entity = 'Resource', id = '') {
    super(`${entity}${id ? ` (${id})` : ''} not found`, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT');
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds = 60) {
    super('Too many requests. Please try again later.', 429, 'RATE_LIMITED');
    this.retryAfter = retryAfterSeconds;
  }
}

// ── Request ID Middleware ────────────────────────────────────

export function requestId(req, _res, next) {
  const supplied = req.headers['x-request-id'];
  req.requestId = typeof supplied === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(supplied)
    ? supplied : randomUUID();
  req.headers['x-request-id'] = req.requestId;
  _res.set('X-Request-ID', req.requestId);
  next();
}

// ── Centralized Error Handler (must be last middleware) ──────

export function errorHandler(err, req, res, _next) {
  // Already sent headers — delegate to Express default
  if (res.headersSent) return _next(err);

  const requestId = req.requestId || '—';

  // Operational errors (thrown intentionally)
  if (err.isOperational) {
    const response = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
      requestId,
    };
    if (err.details) response.error.details = err.details;
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.statusCode).json(response);
  }

  // JSON parse errors from Express body parser
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'MALFORMED_JSON',
        message: 'Malformed JSON payload syntax',
      },
      requestId,
    });
  }

  if (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request exceeds the allowed size.' }, requestId });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ success: false, error: { code: 'INVALID_UPLOAD', message: 'Invalid upload fields or file count.' }, requestId });
  }

  // Unexpected errors — log with ID for debugging
  const errorId = randomUUID().slice(0, 12);
  console.error(`[ERROR ${errorId}] requestId=${requestId} path=${req.path}`, err);

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      errorId,
    },
    requestId,
  });
}
