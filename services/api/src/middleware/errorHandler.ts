import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/apiError.js';
import { sendError } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';
import type { ApiErrorDetail } from '@autodesk/shared-types';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  // If response is already sent, delegate to default express handler
  if (res.headersSent) {
    return;
  }

  // Handle known AppError instances
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(`[AppError ${err.code}] ${err.message}`, {
        code: err.code,
        statusCode: err.statusCode,
        url: req.originalUrl,
        method: req.method,
      });
    } else {
      logger.warn(`[AppError ${err.code}] ${err.message}`, {
        code: err.code,
        statusCode: err.statusCode,
        details: err.details,
      });
    }

    sendError(res, err.statusCode, err.code, err.message, err.details, err.stack);
    return;
  }

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    const details: ApiErrorDetail[] = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));

    logger.warn(`[ValidationError] Schema validation failed`, { details });

    sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed for one or more fields', details);
    return;
  }

  // Handle standard JavaScript errors or unexpected errors
  const standardError = err instanceof Error ? err : new Error(String(err));
  logger.error(`[UnhandledError] ${standardError.message}`, {
    name: standardError.name,
    stack: standardError.stack,
    url: req.originalUrl,
    method: req.method,
  });

  sendError(
    res,
    500,
    'INTERNAL_SERVER_ERROR',
    'An internal server error occurred. Please contact the administrator.',
    undefined,
    standardError.stack,
  );
}
