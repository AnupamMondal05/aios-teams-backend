import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, 'Route not found'));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }

  const isMulterError = error?.name === 'MulterError';
  const statusCode = error instanceof ApiError ? error.statusCode : isMulterError ? 400 : 500;
  const message =
    error instanceof ApiError
      ? error.message
      : isMulterError
        ? error.code === 'LIMIT_FILE_SIZE'
          ? 'Audio file exceeds the configured size limit'
          : 'Invalid audio upload'
      : statusCode === 500
        ? 'Internal server error'
        : error.message;
  const errors = error instanceof ApiError ? error.errors : [];

  if (env.NODE_ENV !== 'test' && statusCode === 500) {
    console.error(`Unhandled request error (${error.name || 'Error'}).`);
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors
  });
}
