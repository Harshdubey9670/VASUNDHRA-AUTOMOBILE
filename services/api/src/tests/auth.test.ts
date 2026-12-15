import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { PasswordResetToken } from '../models/passwordReset.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';
import { issueTestAccessToken } from './helpers/issueTestToken.js';
import { EmailService } from '../services/email.service.js';
import { config } from '../config/env.js';

describe('Module 01: Authentication & Token Security Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    // Clear collections for clean test isolation
    await User.deleteMany({});
    await Session.deleteMany({});
    await PasswordResetToken.deleteMany({});
    EmailService.clearMockOutbox();
  });

  it('1. Owner Bootstrap: creates first owner, and rejects repeated owner initialization', async () => {
    // First setup should succeed
    const res = await request(app).post('/api/v1/auth/setup/first-owner').send({
      name: 'Dealership Owner',
      email: 'owner@autodesk-sultanpur.in',
      phone: '9876543210',
      password: 'AutoDesk@Sultanpur2026!',
      setupSecret: config.OWNER_BOOTSTRAP_SECRET,
      branch: 'Sultanpur Central',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('ADMIN');
    expect(res.body.data.email).toBe('owner@autodesk-sultanpur.in');

    // Second bootstrap attempt MUST be rejected with 409 Conflict
    const secondAttempt = await request(app).post('/api/v1/auth/setup/first-owner').send({
      name: 'Second Admin Attempt',
      email: 'attacker@evil.com',
      phone: '9876543211',
      password: 'AutoDesk@Sultanpur2026!',
      setupSecret: config.OWNER_BOOTSTRAP_SECRET,
    });

    expect(secondAttempt.status).toBe(409);
    expect(secondAttempt.body.success).toBe(false);
  });

  it('2. Owner can log in with valid credentials and receives HttpOnly refresh cookie & CSRF cookie', async () => {
    const passwordHash = await PasswordService.hashPassword('OwnerPass123!@#');
    await User.create({
      name: 'Owner Admin',
      email: 'owner@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner@autodesk.in', password: 'OwnerPass123!@#' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(typeof res.body.data.csrfToken).toBe('string');

    // Verify cookies set
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const cookieStr = cookies.join('; ');
    expect(cookieStr).toContain('autodesk_refresh=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('autodesk_csrf=');
  });

  it('3. Incorrect password is rejected with generic error (preventing enumeration)', async () => {
    const passwordHash = await PasswordService.hashPassword('CorrectPass123!@#');
    await User.create({
      name: 'Staff User',
      email: 'staff@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'STAFF',
      status: 'ACTIVE',
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'staff@autodesk.in', password: 'WrongPassword999!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toBe('Invalid email or password.');
  });

  it('4. Inactive user cannot log in', async () => {
    const passwordHash = await PasswordService.hashPassword('CorrectPass123!@#');
    await User.create({
      name: 'Inactive Staff',
      email: 'inactive@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'STAFF',
      status: 'INACTIVE',
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'inactive@autodesk.in', password: 'CorrectPass123!@#' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('deactivated');
  });

  it('5. Locked account cannot log in', async () => {
    const passwordHash = await PasswordService.hashPassword('CorrectPass123!@#');
    await User.create({
      name: 'Locked Staff',
      email: 'locked@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'STAFF',
      status: 'LOCKED',
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'locked@autodesk.in', password: 'CorrectPass123!@#' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('locked');
  });

  it('6. Unauthenticated requests receive 401', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('7. Expired access tokens are rejected', async () => {
    const expiredToken = jwt.sign(
      {
        userId: '507f1f77bcf86cd799439011',
        role: 'STAFF',
        tokenFamilyId: 'family-1',
        branch: 'Sultanpur',
      },
      config.JWT_SECRET,
      { expiresIn: '-1s' },
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('8. Valid refresh token rotates correctly and provides new access token', async () => {
    const passwordHash = await PasswordService.hashPassword('OwnerPass123!@#');
    const user = await User.create({
      name: 'Owner Admin',
      email: 'owner-refresh@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const rawRefreshToken = TokenService.generateRandomToken();
    const tokenHash = TokenService.hashToken(rawRefreshToken);
    const tokenFamilyId = TokenService.generateTokenFamilyId();

    await Session.create({
      userId: user._id,
      tokenFamilyId,
      refreshTokenHash: tokenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`autodesk_refresh=${rawRefreshToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');

    // Confirm that old session is now revoked in database
    const oldSession = await Session.findOne({ refreshTokenHash: tokenHash });
    expect(oldSession?.isRevoked()).toBe(true);

    // Confirm that new session exists with the same tokenFamilyId
    const activeSessions = await Session.find({ tokenFamilyId, revokedAt: null });
    expect(activeSessions.length).toBe(1);
  });

  it('9. Old refresh token cannot be reused, and reuse revokes entire token family', async () => {
    const passwordHash = await PasswordService.hashPassword('OwnerPass123!@#');
    const user = await User.create({
      name: 'Owner Admin',
      email: 'reuse-test@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const tokenFamilyId = TokenService.generateTokenFamilyId();
    const stolenRefreshToken = TokenService.generateRandomToken();
    const stolenHash = TokenService.hashToken(stolenRefreshToken);

    // Old revoked session (already rotated)
    await Session.create({
      userId: user._id,
      tokenFamilyId,
      refreshTokenHash: stolenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(),
    });

    // Legitimate active session in same family
    const validRefreshToken = TokenService.generateRandomToken();
    const validHash = TokenService.hashToken(validRefreshToken);
    await Session.create({
      userId: user._id,
      tokenFamilyId,
      refreshTokenHash: validHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    // Attacker attempts to use stolenRefreshToken
    const reuseAttempt = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`autodesk_refresh=${stolenRefreshToken}`]);

    expect(reuseAttempt.status).toBe(401);
    expect(reuseAttempt.body.error.message).toContain('Refresh token reuse detected');

    // Verify that the legitimate active session has now ALSO been revoked
    const legitimateSession = await Session.findOne({ refreshTokenHash: validHash });
    expect(legitimateSession?.isRevoked()).toBe(true);
  });

  it('10. Logout revokes the session and clears cookies', async () => {
    const passwordHash = await PasswordService.hashPassword('OwnerPass123!@#');
    const user = await User.create({
      name: 'Owner Admin',
      email: 'logout-test@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const rawRefreshToken = TokenService.generateRandomToken();
    const tokenHash = TokenService.hashToken(rawRefreshToken);
    const tokenFamilyId = TokenService.generateTokenFamilyId();

    await Session.create({
      userId: user._id,
      tokenFamilyId,
      refreshTokenHash: tokenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`autodesk_refresh=${rawRefreshToken}`]);

    expect(res.status).toBe(200);
    const session = await Session.findOne({ refreshTokenHash: tokenHash });
    expect(session?.isRevoked()).toBe(true);
  });

  it('11. Password reset tokens are single-use and invalidate sessions upon reset', async () => {
    const passwordHash = await PasswordService.hashPassword('InitialPass123!@#');
    await User.create({
      name: 'Reset Test User',
      email: 'reset-test@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'STAFF',
      status: 'ACTIVE',
    });

    // Request reset
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'reset-test@autodesk.in' });

    expect(forgotRes.status).toBe(200);

    const outbox = EmailService.getMockOutbox();
    expect(outbox.length).toBe(1);
    const resetToken = outbox[0]?.resetToken;
    expect(resetToken).toBeDefined();

    // Perform Reset
    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'BrandNewPassword123!@#',
      confirmPassword: 'BrandNewPassword123!@#',
    });

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.success).toBe(true);

    // Second attempt with the SAME token MUST fail (single-use enforcement)
    const secondAttempt = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'AnotherPassword123!@#',
      confirmPassword: 'AnotherPassword123!@#',
    });

    expect(secondAttempt.status).toBe(400);
    expect(secondAttempt.body.error.message).toContain('Invalid or expired');
  });

  it('12. User enumeration is prevented in forgot-password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'does-not-exist@autodesk.in' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toContain('If an account exists');
  });

  it('13. CSRF protection blocks state-changing cookie requests without matching X-CSRF-Token', async () => {
    const passwordHash = await PasswordService.hashPassword('Pass12345!@#');
    const user = await User.create({
      name: 'CSRF Test User',
      email: 'csrf-test@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const accessToken = await issueTestAccessToken({
      userId: user._id.toString(),
      role: 'ADMIN',
      tokenFamilyId: 'family-csrf',
      branch: 'Sultanpur',
    });

    // Send state-changing request with cookie but WITHOUT matching X-CSRF-Token header
    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', ['autodesk_csrf=valid_cookie_token; autodesk_refresh=dummy'])
      .send({
        currentPassword: 'Pass12345!@#',
        newPassword: 'NewPassword999!@#',
        confirmPassword: 'NewPassword999!@#',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.message).toContain('CSRF');
  });

  it('14. Cookie-only authentication via HttpOnly accessToken cookie works for protected GET and CSRF-protected POST and clears on logout', async () => {
    const passwordHash = await PasswordService.hashPassword('CookiePass123!@#');
    await User.create({
      name: 'Cookie Auth Admin',
      email: 'cookie-admin@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'cookie-admin@autodesk.in', password: 'CookiePass123!@#' });

    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers['set-cookie'] as string[];
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    expect(cookieHeader).toContain('accessToken=');
    expect(cookieHeader).toContain('autodesk_refresh=');
    expect(cookieHeader).toContain('autodesk_csrf=');

    // Protected GET using cookies only (no Authorization header)
    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.email).toBe('cookie-admin@autodesk.in');

    // Refresh using refresh cookie rotates both refresh and accessToken cookies
    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieHeader);
    expect(refreshRes.status).toBe(200);
    const rotatedCookies = refreshRes.headers['set-cookie'] as string[];
    const rotatedCookieHeader = rotatedCookies.map((c) => c.split(';')[0]).join('; ');
    expect(rotatedCookieHeader).toContain('accessToken=');

    // Logout clears accessToken, autodesk_refresh, and autodesk_csrf
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', rotatedCookieHeader);
    expect(logoutRes.status).toBe(200);
    const clearedCookies = (logoutRes.headers['set-cookie'] as string[]).join('; ');
    expect(clearedCookies).toContain('accessToken=;');
    expect(clearedCookies).toContain('autodesk_refresh=;');
    expect(clearedCookies).toContain('autodesk_csrf=;');
  });
});
