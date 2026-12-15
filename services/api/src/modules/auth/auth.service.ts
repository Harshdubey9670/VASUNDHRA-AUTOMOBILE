import { User } from '../../models/user.model.js';
import { Session } from '../../models/session.model.js';
import { PasswordResetToken } from '../../models/passwordReset.model.js';
import { PasswordService } from '../../services/password.service.js';
import { TokenService } from '../../services/token.service.js';
import { EmailService } from '../../services/email.service.js';
import { AuditService } from '../../services/audit.service.js';
import {
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/apiError.js';
import { config } from '../../config/env.js';
import type {
  LoginInput,
  FirstOwnerBootstrapInput,
  ChangePasswordInput,
  ForgotPasswordInput,
  ResetPasswordInput,
} from '@autodesk/validation';
import type { UserSummary, SessionSummary } from '@autodesk/shared-types';

export interface AuthSuccessPayload {
  user: UserSummary;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export class AuthService {
  /**
   * One-time first owner setup.
   * Can only succeed when zero ADMIN users exist in the database.
   */
  public async bootstrapFirstOwner(
    input: FirstOwnerBootstrapInput,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSummary> {
    const existingAdminCount = await User.countDocuments({ role: 'ADMIN' });
    if (existingAdminCount > 0) {
      throw new ConflictError('First owner setup has already been completed.');
    }

    if (input.setupSecret !== config.OWNER_BOOTSTRAP_SECRET) {
      throw new ForbiddenError('Invalid setup secret.');
    }

    const emailTaken = await User.findOne({ email: input.email.toLowerCase() });
    if (emailTaken) {
      throw new ConflictError('A user with this email address already exists.');
    }

    const passwordHash = await PasswordService.hashPassword(input.password);

    const owner = await User.create({
      name: input.name,
      email: input.email.toLowerCase(),
      phone: input.phone,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      branch: input.branch,
    });

    await AuditService.record({
      action: 'OWNER_BOOTSTRAP',
      performedByUserId: owner._id.toString(),
      targetEntity: 'User',
      targetEntityId: owner._id.toString(),
      ipAddress,
      userAgent,
      metadata: { email: owner.email, branch: owner.branch },
    });

    return owner.toSummary();
  }

  /**
   * Authenticates user, creates session, rotates credentials, and handles rate limiting / lockouts.
   */
  public async login(
    input: LoginInput,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthSuccessPayload> {
    const email = input.email.toLowerCase();
    const user = await User.findOne({ email }).select('+passwordHash');

    if (!user) {
      // Constant-time dummy verification to defeat timing attacks
      await PasswordService.verifyPassword(
        input.password,
        '$argon2id$v=19$m=4096,t=1,p=1$e5emCatngiokfhBpG1vmVw$TAm8mg70zg8bsoFRlnL7oQ5wKFNUCcWAk32L58A887I',
      );
      await AuditService.record({
        action: 'AUTH_LOGIN_FAILURE',
        performedByUserId: 'anonymous',
        targetEntity: 'Auth',
        targetEntityId: email,
        ipAddress,
        userAgent,
        metadata: { reason: 'User not found' },
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    // Check account status and lockouts
    if (user.status === 'INACTIVE') {
      await AuditService.record({
        action: 'AUTH_LOGIN_FAILURE',
        performedByUserId: user._id.toString(),
        targetEntity: 'Auth',
        targetEntityId: user._id.toString(),
        ipAddress,
        userAgent,
        metadata: { reason: 'Account inactive' },
      });
      throw new ForbiddenError('Account has been deactivated. Please contact an administrator.');
    }

    if (user.isLocked()) {
      await AuditService.record({
        action: 'AUTH_LOGIN_FAILURE',
        performedByUserId: user._id.toString(),
        targetEntity: 'Auth',
        targetEntityId: user._id.toString(),
        ipAddress,
        userAgent,
        metadata: { reason: 'Account locked' },
      });
      throw new ForbiddenError(
        'Account is temporarily locked due to repeated failed login attempts. Please try again later.',
      );
    }

    const isValidPassword = await PasswordService.verifyPassword(input.password, user.passwordHash);

    if (!isValidPassword) {
      await user.incrementFailedAttempts();
      await AuditService.record({
        action: 'AUTH_LOGIN_FAILURE',
        performedByUserId: user._id.toString(),
        targetEntity: 'Auth',
        targetEntityId: user._id.toString(),
        ipAddress,
        userAgent,
        metadata: { reason: 'Invalid password', attempts: user.failedLoginAttempts },
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    // Success: reset failed attempts and record login
    await user.resetFailedAttempts();
    user.lastLoginAt = new Date();
    await user.save();

    // Create session and token family
    const tokenFamilyId = TokenService.generateTokenFamilyId();
    const rawRefreshToken = TokenService.generateRandomToken();
    const refreshTokenHash = TokenService.hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await Session.create({
      userId: user._id,
      tokenFamilyId,
      refreshTokenHash,
      userAgent,
      ipAddress,
      expiresAt,
    });

    const accessToken = TokenService.generateAccessToken({
      userId: user._id.toString(),
      role: user.role,
      tokenFamilyId,
      branch: user.branch,
    });

    const csrfToken = TokenService.generateCsrfToken();

    await AuditService.record({
      action: 'AUTH_LOGIN_SUCCESS',
      performedByUserId: user._id.toString(),
      targetEntity: 'Auth',
      targetEntityId: user._id.toString(),
      ipAddress,
      userAgent,
      metadata: { role: user.role, branch: user.branch },
    });

    return {
      user: user.toSummary(),
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken,
    };
  }

  /**
   * Refreshes access token with Refresh Token Rotation and Token Reuse Detection.
   */
  public async refresh(
    rawRefreshToken: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthSuccessPayload> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Missing refresh token.');
    }

    const tokenHash = TokenService.hashToken(rawRefreshToken);
    const session = await Session.findOne({ refreshTokenHash: tokenHash });

    if (!session) {
      throw new UnauthorizedError('Invalid or expired refresh token.');
    }

    // TOKEN REUSE DETECTION
    if (session.isRevoked()) {
      // Invalidate the ENTIRE token family immediately!
      await Session.updateMany(
        { tokenFamilyId: session.tokenFamilyId },
        { $set: { revokedAt: new Date() } },
      );

      await AuditService.record({
        action: 'AUTH_REFRESH_TOKEN_REUSE',
        performedByUserId: session.userId.toString(),
        targetEntity: 'Session',
        targetEntityId: session.tokenFamilyId,
        ipAddress,
        userAgent,
        metadata: { tokenFamilyId: session.tokenFamilyId },
      });

      throw new UnauthorizedError(
        'Security alert: Refresh token reuse detected. All sessions in this family have been terminated.',
      );
    }

    if (session.isExpired()) {
      session.revokedAt = new Date();
      await session.save();
      throw new UnauthorizedError('Refresh token has expired. Please log in again.');
    }

    // Check user account status
    const user = await User.findById(session.userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenError('Account is not active.');
    }

    // Rotate: revoke the current session token and issue a new one in the same family
    session.revokedAt = new Date();
    await session.save();

    const newRawRefreshToken = TokenService.generateRandomToken();
    const newRefreshTokenHash = TokenService.hashToken(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await Session.create({
      userId: user._id,
      tokenFamilyId: session.tokenFamilyId,
      refreshTokenHash: newRefreshTokenHash,
      userAgent: userAgent || session.userAgent,
      ipAddress: ipAddress || session.ipAddress,
      expiresAt: newExpiresAt,
    });

    const accessToken = TokenService.generateAccessToken({
      userId: user._id.toString(),
      role: user.role,
      tokenFamilyId: session.tokenFamilyId,
      branch: user.branch,
    });

    const csrfToken = TokenService.generateCsrfToken();

    return {
      user: user.toSummary(),
      accessToken,
      refreshToken: newRawRefreshToken,
      csrfToken,
    };
  }

  /**
   * Logs out the user and revokes their session.
   */
  public async logout(
    rawRefreshToken?: string,
    tokenFamilyId?: string,
    userId?: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = TokenService.hashToken(rawRefreshToken);
      const matched = await Session.findOne({ refreshTokenHash: tokenHash })
        .select('tokenFamilyId userId')
        .lean();
      if (matched) {
        await Session.updateMany(
          { tokenFamilyId: matched.tokenFamilyId, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
      }
    }

    if (tokenFamilyId) {
      await Session.updateMany(
        { tokenFamilyId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }

    if (userId) {
      await AuditService.record({
        action: 'AUTH_LOGOUT',
        performedByUserId: userId,
        targetEntity: 'Auth',
        targetEntityId: userId,
        ipAddress,
        userAgent,
      });
    }
  }

  /**
   * Changes password, verifies current password, updates timestamp, and revokes other sessions.
   */
  public async changePassword(
    userId: string,
    input: ChangePasswordInput,
    currentTokenFamilyId?: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user) {
      throw new NotFoundError('User not found.');
    }

    const isValidPassword = await PasswordService.verifyPassword(
      input.currentPassword,
      user.passwordHash,
    );

    if (!isValidPassword) {
      throw new BadRequestError('Current password is incorrect.');
    }

    const newHash = await PasswordService.hashPassword(input.newPassword);
    user.passwordHash = newHash;
    user.passwordChangedAt = new Date();
    await user.save();

    // Revoke all other sessions for this user except current token family (or all)
    const revokeQuery: Record<string, unknown> = {
      userId: user._id,
      revokedAt: null,
    };
    if (currentTokenFamilyId) {
      revokeQuery.tokenFamilyId = { $ne: currentTokenFamilyId };
    }
    await Session.updateMany(revokeQuery, { $set: { revokedAt: new Date() } });

    await AuditService.record({
      action: 'AUTH_PASSWORD_CHANGE',
      performedByUserId: userId,
      targetEntity: 'User',
      targetEntityId: userId,
      ipAddress,
      userAgent,
    });
  }

  /**
   * Generates single-use password reset token and sends email.
   * Always returns a generic response to prevent user account enumeration.
   */
  public async forgotPassword(
    input: ForgotPasswordInput,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ message: string; previewToken?: string }> {
    const email = input.email.toLowerCase();
    const user = await User.findOne({ email, status: 'ACTIVE' });

    if (user) {
      // Invalidate any existing unused reset tokens for this user
      await PasswordResetToken.deleteMany({ userId: user._id, usedAt: null });

      const rawToken = TokenService.generateRandomToken(32);
      const tokenHash = TokenService.hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

      const resetDoc = await PasswordResetToken.create({
        userId: user._id,
        tokenHash,
        expiresAt,
      });

      const dispatchResult = await EmailService.sendPasswordResetEmail(
        user.email,
        rawToken,
        user.name,
      );

      if (!dispatchResult.sent) {
        // Delete unused reset token so an undelivered token cannot linger
        await PasswordResetToken.deleteOne({ _id: resetDoc._id });

        await AuditService.record({
          action: 'AUTH_PASSWORD_RESET_REQUEST',
          status: 'FAILURE',
          performedByUserId: user._id.toString(),
          targetEntity: 'User',
          targetEntityId: user._id.toString(),
          ipAddress,
          userAgent,
          metadata: {
            provider: dispatchResult.provider,
            reason: 'Email delivery failed',
          },
        });

        throw new ServiceUnavailableError(
          'Unable to dispatch password reset instructions at this time. Please try again later.',
          'EMAIL_DELIVERY_FAILED',
        );
      }

      await AuditService.record({
        action: 'AUTH_PASSWORD_RESET_REQUEST',
        performedByUserId: user._id.toString(),
        targetEntity: 'User',
        targetEntityId: user._id.toString(),
        ipAddress,
        userAgent,
      });

      return {
        message:
          'If an account exists with this email address, password reset instructions have been sent.',
        ...(dispatchResult.previewToken ? { previewToken: dispatchResult.previewToken } : {}),
      };
    }

    // Generic response when account does not exist
    return {
      message:
        'If an account exists with this email address, password reset instructions have been sent.',
    };
  }

  /**
   * Resets password using single-use reset token and invalidates all active sessions.
   */
  public async resetPassword(
    input: ResetPasswordInput,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ message: string }> {
    const tokenHash = TokenService.hashToken(input.token);
    const resetDoc = await PasswordResetToken.findOne({ tokenHash });

    if (!resetDoc || !resetDoc.isValid()) {
      throw new BadRequestError('Invalid or expired password reset token.');
    }

    const user = await User.findById(resetDoc.userId);
    if (!user) {
      throw new NotFoundError('User associated with this reset token was not found.');
    }

    const newHash = await PasswordService.hashPassword(input.newPassword);
    user.passwordHash = newHash;
    user.passwordChangedAt = new Date();
    await user.resetFailedAttempts();
    await user.save();

    // Mark reset token as used (single-use enforcement)
    resetDoc.usedAt = new Date();
    await resetDoc.save();

    // Invalidate all active sessions for this user
    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    await AuditService.record({
      action: 'AUTH_PASSWORD_RESET_SUCCESS',
      performedByUserId: user._id.toString(),
      targetEntity: 'User',
      targetEntityId: user._id.toString(),
      ipAddress,
      userAgent,
    });

    return {
      message: 'Password has been reset successfully. Please log in with your new credentials.',
    };
  }

  /**
   * Lists active sessions for a user.
   */
  public async getSessions(userId: string, currentFamilyId?: string): Promise<SessionSummary[]> {
    const sessions = await Session.find({
      userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    return sessions.map((s) => s.toSummary(currentFamilyId));
  }

  /**
   * Revokes a specific session for a user.
   */
  public async revokeSession(
    userId: string,
    sessionId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const session = await Session.findOne({ _id: sessionId, userId, revokedAt: null });
    if (!session) {
      throw new NotFoundError('Active session not found.');
    }

    // Revoke the entire token family immediately so existing access tokens cannot outlive revocation
    await Session.updateMany(
      { userId: userId, tokenFamilyId: session.tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    await AuditService.record({
      action: 'AUTH_SESSION_REVOKED',
      performedByUserId: userId,
      targetEntity: 'Session',
      targetEntityId: sessionId,
      ipAddress,
      userAgent,
    });
  }
}

export const authService = new AuthService();
