import type { Request, Response, NextFunction } from 'express';
import { ForbiddenError } from '../utils/apiError.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Validates CSRF double-submit token for cookie-based browser sessions.
 * Allows pure Authorization Bearer clients to pass if no auth cookies are involved.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  // Safe HTTP methods don't need CSRF check
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  // If request is purely API token via Authorization header (without auth cookies), bypass CSRF
  const authHeader = req.headers.authorization;
  const hasAuthCookie = Boolean(
    req.cookies?.accessToken || req.cookies?.autodesk_refresh || req.cookies?.autodesk_csrf,
  );

  // If client relies on cookie authentication, enforce CSRF
  if (hasAuthCookie || !authHeader) {
    const csrfHeader = req.headers['x-csrf-token'] as string | undefined;
    const csrfCookie = req.cookies?.autodesk_csrf as string | undefined;

    if (!csrfHeader || !csrfCookie || csrfHeader !== csrfCookie) {
      throw new ForbiddenError('Invalid or missing CSRF token. Please refresh your session.');
    }
  }

  next();
}
