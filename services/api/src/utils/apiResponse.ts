import type { Response } from 'express';
import type { ApiResponseSuccess, ApiResponseError, ApiErrorDetail } from '@autodesk/shared-types';

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  message?: string,
  meta?: ApiResponseSuccess<T>['meta'],
): Response {
  const responsePayload: ApiResponseSuccess<T> = {
    success: true,
    ...(message ? { message } : {}),
    data,
    ...(meta ? { meta } : {}),
    timestamp: new Date().toISOString(),
  };

  return res.status(statusCode).json(responsePayload);
}

export function sendCreated<T>(
  res: Response,
  data: T,
  message = 'Resource created successfully',
  meta?: ApiResponseSuccess<T>['meta'],
): Response {
  return sendSuccess(res, data, 201, message, meta);
}

export function sendError(
  res: Response,
  statusCode = 500,
  code = 'INTERNAL_ERROR',
  message = 'An unexpected error occurred',
  details?: ApiErrorDetail[],
  stack?: string,
): Response {
  const isProduction = process.env.NODE_ENV === 'production';

  const responsePayload: ApiResponseError = {
    success: false,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
      ...(!isProduction && stack ? { stack } : {}),
    },
    timestamp: new Date().toISOString(),
  };

  return res.status(statusCode).json(responsePayload);
}
