import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { CookieOptions } from 'express';
import type { UserRole } from '@autodesk/shared-types';
import { config, isProduction } from '../config/env.js';

export interface AccessTokenPayload {
  userId: string;
  role: UserRole;
  tokenFamilyId: string;
  branch: string;
  iat?: number;
  exp?: number;
}

export class TokenService {
  /**
   * Hashes a raw token string (refresh token or reset token) with SHA-256 for secure storage.
   */
  public static hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  /**
   * Generates a cryptographically strong random token (hex string).
   */
  public static generateRandomToken(bytes = 40): string {
    return crypto.randomBytes(bytes).toString('hex');
  }

  /**
   * Generates a new Token Family UUID.
   */
  public static generateTokenFamilyId(): string {
    return crypto.randomUUID();
  }

  /**
   * Signs a short-lived JWT access token.
   */
  public static generateAccessToken(payload: Omit<AccessTokenPayload, 'iat' | 'exp'>): string {
    return jwt.sign(payload, config.JWT_SECRET, {
      expiresIn: config.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  }

  /**
   * Verifies and decodes a JWT access token.
   */
  public static verifyAccessToken(token: string): AccessTokenPayload {
    return jwt.verify(token, config.JWT_SECRET) as AccessTokenPayload;
  }

  /**
   * Generates a CSRF token.
   */
  public static generateCsrfToken(): string {
    return crypto.randomBytes(24).toString('hex');
  }

  /**
   * Cookie configuration for the HttpOnly Access Token.
   */
  public static getAccessTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      path: '/',
      maxAge: 15 * 60 * 1000, // 15 minutes
    };
  }

  /**
   * Cookie configuration for the HttpOnly Refresh Token.
   */
  public static getRefreshTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      path: '/api/v1/auth',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    };
  }

  /**
   * Cookie configuration for the CSRF Token (read by frontend JS).
   */
  public static getCsrfCookieOptions(): CookieOptions {
    return {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    };
  }
}
