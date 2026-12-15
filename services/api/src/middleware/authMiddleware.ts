import type { Request, Response, NextFunction } from 'express';
import type { UserRole, UserSummary, Permission } from '@autodesk/shared-types';
import { hasPermission } from '@autodesk/shared-types';
import { UnauthorizedError, ForbiddenError } from '../utils/apiError.js';
import { TokenService } from '../services/token.service.js';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';

// Extend Express Request to include authenticated user and session metadata
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserSummary;
      tokenFamilyId?: string;
    }
  }
}

/**
 * Authenticates the request via JWT access token in the Authorization header or cookie.
 * Validates active account status and token issue time against password changes.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    let token: string | undefined;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (req.cookies?.accessToken) {
      token = req.cookies.accessToken;
    }

    if (!token) {
      throw new UnauthorizedError('Authentication required. Missing access token.');
    }

    let payload;
    try {
      payload = TokenService.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired access token. Please refresh your session.');
    }

    // Verify user in database to ensure account wasn't deactivated/locked since token creation
    const user = await User.findById(payload.userId);
    if (!user) {
      throw new UnauthorizedError('User account not found.');
    }

    if (user.status === 'INACTIVE') {
      throw new ForbiddenError(
        'User account has been deactivated. Please contact an administrator.',
      );
    }

    if (user.isLocked()) {
      throw new ForbiddenError('Account is temporarily locked due to repeated failed logins.');
    }

    // If password was changed after the token was issued, invalidate this token
    if (user.passwordChangedAt && payload.iat) {
      const passwordChangedTime = Math.floor(user.passwordChangedAt.getTime() / 1000);
      if (passwordChangedTime > payload.iat) {
        throw new UnauthorizedError(
          'Password was changed. Please log in again with your new password.',
        );
      }
    }

    // Verify active non-revoked session family in MongoDB (ensures immediate revocation on logout/revoke/reuse)
    if (!payload.tokenFamilyId) {
      throw new UnauthorizedError('Invalid access token: missing session family.');
    }

    const activeSession = await Session.exists({
      userId: user._id,
      tokenFamilyId: payload.tokenFamilyId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!activeSession) {
      throw new UnauthorizedError('Session has been revoked or expired. Please log in again.');
    }

    req.user = user.toSummary();
    req.tokenFamilyId = payload.tokenFamilyId;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Ensures the authenticated user has an ACTIVE status.
 */
export function requireActiveUser(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required.');
  }

  if (req.user.status !== 'ACTIVE') {
    throw new ForbiddenError('Active user status is required.');
  }

  next();
}

/**
 * Restricts access to specific role(s).
 */
export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required to verify permissions.');
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError(
        `Access denied. Role '${req.user.role}' is not authorized. Required: [${allowedRoles.join(', ')}]`,
      );
    }

    next();
  };
}

/**
 * Enforces specific granular permissions using the centralized permission policy.
 */
export function enforcePermissions(...requiredPermissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required to verify permissions.');
    }

    const missingPermissions = requiredPermissions.filter(
      (perm) => !hasPermission(req.user!.role, perm),
    );

    if (missingPermissions.length > 0) {
      throw new ForbiddenError(
        `Access denied. Missing required permissions: [${missingPermissions.join(', ')}]`,
      );
    }

    next();
  };
}
