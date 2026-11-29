import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';

describe('Module 01: RBAC & User Administration Security Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  beforeEach(async () => {
    await User.deleteMany({});
    await Session.deleteMany({});

    const passwordHash = await PasswordService.hashPassword('SharedPass123!@#');

    adminUser = await User.create({
      name: 'Owner Admin',
      email: 'admin@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    managerUser = await User.create({
      name: 'Branch Manager',
      email: 'manager@autodesk.in',
      phone: '9876543211',
      passwordHash,
      role: 'MANAGER',
      status: 'ACTIVE',
    });

    staffUser = await User.create({
      name: 'Sales Staff',
      email: 'staff@autodesk.in',
      phone: '9876543212',
      passwordHash,
      role: 'STAFF',
      status: 'ACTIVE',
    });

    adminToken = TokenService.generateAccessToken({
      userId: adminUser._id.toString(),
      role: 'ADMIN',
      tokenFamilyId: 'family-admin',
      branch: 'Sultanpur Central',
    });

    managerToken = TokenService.generateAccessToken({
      userId: managerUser._id.toString(),
      role: 'MANAGER',
      tokenFamilyId: 'family-manager',
      branch: 'Sultanpur Central',
    });

    staffToken = TokenService.generateAccessToken({
      userId: staffUser._id.toString(),
      role: 'STAFF',
      tokenFamilyId: 'family-staff',
      branch: 'Sultanpur Central',
    });
  });

  it('1. STAFF cannot access ADMIN user management endpoints (receives 403)', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('Access denied');
  });

  it('2. MANAGER cannot access ADMIN user management endpoints (receives 403)', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('Access denied');
  });

  it('3. ADMIN can list users successfully', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(3);
  });

  it('4. ADMIN can create a MANAGER or STAFF user', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'New Executive',
        email: 'new.staff@autodesk.in',
        phone: '9876543219',
        role: 'STAFF',
        password: 'Password123!@#',
        branch: 'Sultanpur Central',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('STAFF');
  });

  it('5. Cannot create an ADMIN user via normal user creation endpoint (prevent privilege escalation)', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Escalated Admin Attempt',
        email: 'evil.admin@autodesk.in',
        phone: '9876543219',
        role: 'ADMIN',
        password: 'Password123!@#',
        branch: 'Sultanpur Central',
      });

    expect(res.status).toBe(422); // Validation error: role must be MANAGER or STAFF
    expect(res.body.success).toBe(false);
  });

  it('6. STAFF cannot modify roles or user status', async () => {
    const res = await request(app)
      .patch(`/api/v1/users/${staffUser._id}/role`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ role: 'MANAGER' });

    expect(res.status).toBe(403);
  });

  it('7. Deactivated user loses access immediately on subsequent requests', async () => {
    // Admin deactivates staffUser
    const deactRes = await request(app)
      .patch(`/api/v1/users/${staffUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' });

    expect(deactRes.status).toBe(200);

    // Now staffUser attempts to call /api/v1/auth/me with existing token
    const testRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(testRes.status).toBe(403);
    expect(testRes.body.error.message).toContain('deactivated');
  });

  it('8. Last active ADMIN cannot be deactivated or locked', async () => {
    const res = await request(app)
      .patch(`/api/v1/users/${adminUser._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(
      'Cannot deactivate or lock the only active administrator',
    );
  });

  it('9. Last active ADMIN cannot have their role changed to MANAGER or STAFF', async () => {
    const res = await request(app)
      .patch(`/api/v1/users/${adminUser._id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'MANAGER' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(
      'Cannot change the role of the only active administrator',
    );
  });
});
