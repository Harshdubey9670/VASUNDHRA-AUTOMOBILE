import type { Request, Response, NextFunction } from 'express';
import type { UserRole, UserSummary } from '@autodesk/shared-types';
import { UnauthorizedError, ForbiddenError } from '../utils/apiError.js';

// Extend Express Request to include authenticated user
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserSummary;
    }
  }
}

/**
 * Require valid authentication token.
 * Ready for Module 01 auth integration.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Authentication token missing or invalid');
  }

  // Token extraction logic placeholder for auth module implementation
  next();
}

/**
 * Restrict endpoint access by role (ADMIN, MANAGER, STAFF)
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required to verify permissions');
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError(
        `Access denied. Role '${req.user.role}' is not authorized. Required: [${allowedRoles.join(', ')}]`,
      );
    }

    next();
  };
}
