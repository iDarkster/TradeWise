/**
 * Operational error with an HTTP status, a stable machine-readable code and
 * optional details. The central error handler knows how to serialise it.
 */
export class AppError extends Error {
  constructor(message, { statusCode = 500, code = 'INTERNAL_ERROR', details } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    if (Error.captureStackTrace) Error.captureStackTrace(this, AppError);
  }

  static badRequest(message = 'Bad request', details, code = 'BAD_REQUEST') {
    return new AppError(message, { statusCode: 400, code, details });
  }

  static unauthorized(message = 'Unauthorized', details, code = 'UNAUTHORIZED') {
    return new AppError(message, { statusCode: 401, code, details });
  }

  static forbidden(message = 'Forbidden', details, code = 'FORBIDDEN') {
    return new AppError(message, { statusCode: 403, code, details });
  }

  static notFound(message = 'Not found', details, code = 'NOT_FOUND') {
    return new AppError(message, { statusCode: 404, code, details });
  }

  static conflict(message = 'Conflict', details, code = 'CONFLICT') {
    return new AppError(message, { statusCode: 409, code, details });
  }

  static tooManyRequests(message = 'Too many requests', details, code = 'RATE_LIMITED') {
    return new AppError(message, { statusCode: 429, code, details });
  }
}
