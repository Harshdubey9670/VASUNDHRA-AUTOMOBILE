import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { AuditService } from '../services/audit.service.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';

describe('Module 06C: Security Audit Log APIs & Admin Dashboard Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  beforeEach(async () => {
    await AuditLog.deleteMany({});
    await User.deleteMany({});

    const passwordHash = await PasswordService.hashPassword('AuditPass123!@#');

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
      tokenFamilyId: 'audit-admin',
      branch: 'Sultanpur Central',
    });

    managerToken = TokenService.generateAccessToken({
      userId: managerUser._id.toString(),
      role: 'MANAGER',
      tokenFamilyId: 'audit-manager',
      branch: 'Sultanpur Central',
    });

    staffToken = TokenService.generateAccessToken({
      userId: staffUser._id.toString(),
      role: 'STAFF',
      tokenFamilyId: 'audit-staff',
      branch: 'Sultanpur Central',
    });
  });

  describe('RBAC & Route Authorization', () => {
    it('allows ADMIN and denies unauthenticated, STAFF, and MANAGER across all audit endpoints', async () => {
      const created = await AuditLog.create({
        action: 'AUTH_LOGIN_SUCCESS',
        status: 'SUCCESS',
        performedByUserId: adminUser._id.toString(),
        targetEntity: 'Auth',
        targetEntityId: adminUser._id.toString(),
      });

      const endpoints = [
        '/api/v1/audit/security',
        '/api/v1/audit/security/summary',
        '/api/v1/audit/security/export',
        `/api/v1/audit/security/${created._id.toString()}`,
      ];

      for (const ep of endpoints) {
        const unauth = await request(app).get(ep);
        expect(unauth.status).toBe(401);

        const staffRes = await request(app).get(ep).set('Authorization', `Bearer ${staffToken}`);
        expect(staffRes.status).toBe(403);

        const managerRes = await request(app)
          .get(ep)
          .set('Authorization', `Bearer ${managerToken}`);
        expect(managerRes.status).toBe(403);

        const adminRes = await request(app).get(ep).set('Authorization', `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
      }
    });
  });

  describe('Listing, Filtering, Sorting, Pagination & Missing Actors', () => {
    it('supports pagination, sorting, date ranges, filters, search, and graceful missing actor hydration', async () => {
      const deletedUserId = new mongoose.Types.ObjectId().toString();
      const baseTime = new Date('2026-06-10T10:00:00.000+05:30').getTime();

      const rows = await AuditLog.create([
        {
          action: 'AUTH_LOGIN_SUCCESS',
          status: 'SUCCESS',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'Auth',
          targetEntityId: adminUser._id.toString(),
          timestamp: new Date(baseTime - 3 * 24 * 60 * 60 * 1000),
          metadata: { note: 'old login' },
        },
        {
          action: 'AUTH_LOGIN_FAILURE',
          status: 'FAILURE',
          performedByUserId: 'anonymous',
          targetEntity: 'Auth',
          targetEntityId: 'intruder@example.com',
          timestamp: new Date(baseTime + 1000),
          metadata: { reason: 'User not found' },
        },
        {
          action: 'VAULT_DOC_UPLOAD',
          status: 'SUCCESS',
          performedByUserId: deletedUserId,
          targetEntity: 'VaultDocument',
          targetEntityId: 'DOC-20260610-ABCDEF',
          timestamp: new Date(baseTime + 2000),
          metadata: { documentCode: 'DOC-20260610-ABCDEF', category: 'GST_CERTIFICATE' },
        },
        {
          action: 'USER_ROLE_CHANGE',
          status: 'SUCCESS',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'User',
          targetEntityId: managerUser._id.toString(),
          timestamp: new Date(baseTime + 3000),
          metadata: { previousRole: 'STAFF', newRole: 'MANAGER' },
        },
      ]);

      // Pagination & descending timestamp sort
      const page1 = await request(app)
        .get('/api/v1/audit/security?page=1&limit=2&sortBy=timestamp&sortOrder=desc')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(page1.status).toBe(200);
      expect(page1.body.data.total).toBe(4);
      expect(page1.body.data.totalPages).toBe(2);
      expect(page1.body.data.items.length).toBe(2);
      expect(page1.body.data.items[0].action).toBe('USER_ROLE_CHANGE');
      expect(page1.body.data.items[0].actor.name).toBe('Owner Admin');

      // Missing/deleted actor & anonymous hydration
      const deletedItem = page1.body.data.items[1];
      expect(deletedItem.actor.isDeleted).toBe(true);
      expect(deletedItem.actor.name).toContain('Deleted');

      // Filter by status=FAILURE
      const failRes = await request(app)
        .get('/api/v1/audit/security?status=FAILURE')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(failRes.status).toBe(200);
      expect(failRes.body.data.total).toBe(1);
      expect(failRes.body.data.items[0].actor.id).toBe('anonymous');

      // Filter by date range (excludes the 3-day-old login)
      const dateRes = await request(app)
        .get('/api/v1/audit/security?startDate=2026-06-10&endDate=2026-06-10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dateRes.status).toBe(200);
      expect(dateRes.body.data.total).toBe(3);

      // Search by exact Audit ID and by metadata code
      const idSearch = await request(app)
        .get(`/api/v1/audit/security?search=${rows[2]!._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(idSearch.status).toBe(200);
      expect(idSearch.body.data.total).toBe(1);
      expect(idSearch.body.data.items[0].targetEntityId).toBe('DOC-20260610-ABCDEF');

      // Single item detail endpoint
      const detailRes = await request(app)
        .get(`/api/v1/audit/security/${rows[3]!._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.metadata.newRole).toBe('MANAGER');
    });
  });

  describe('Live Aggregation Summary', () => {
    it('computes accurate metrics from MongoDB across auth, user, KYC, vehicle, and vault events', async () => {
      await AuditLog.create([
        {
          action: 'AUTH_LOGIN_SUCCESS',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'Auth',
          targetEntityId: adminUser._id.toString(),
        },
        {
          action: 'AUTH_LOGIN_FAILURE',
          status: 'FAILURE',
          performedByUserId: 'anonymous',
          targetEntity: 'Auth',
          targetEntityId: 'bad@autodesk.in',
        },
        {
          action: 'AUTH_REFRESH_TOKEN_REUSE',
          status: 'FAILURE',
          performedByUserId: staffUser._id.toString(),
          targetEntity: 'Session',
          targetEntityId: 'fam-1',
        },
        {
          action: 'USER_CREATE',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'User',
          targetEntityId: staffUser._id.toString(),
        },
        {
          action: 'CUSTOMER_DOC_UPLOAD',
          performedByUserId: staffUser._id.toString(),
          targetEntity: 'CustomerDocument',
          targetEntityId: 'c1',
        },
        {
          action: 'VEHICLE_DOC_DOWNLOAD',
          performedByUserId: managerUser._id.toString(),
          targetEntity: 'VehicleDocument',
          targetEntityId: 'v1',
        },
        {
          action: 'VAULT_DOC_UPLOAD',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'VaultDocument',
          targetEntityId: 'vd1',
        },
        {
          action: 'VAULT_DOC_ARCHIVE',
          performedByUserId: managerUser._id.toString(),
          targetEntity: 'VaultDocument',
          targetEntityId: 'vd1',
        },
        {
          action: 'VAULT_DOC_DELETE',
          performedByUserId: adminUser._id.toString(),
          targetEntity: 'VaultDocument',
          targetEntityId: 'vd1',
        },
      ]);

      const summaryRes = await request(app)
        .get('/api/v1/audit/security/summary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(summaryRes.status).toBe(200);
      const data = summaryRes.body.data;
      expect(data.totalEvents).toBe(9);
      expect(data.successfulLogins).toBe(1);
      expect(data.failedLogins).toBe(1);
      expect(data.tokenReuseAlerts).toBe(1);
      expect(data.securityAlerts).toBe(2);
      expect(data.userManagementEvents).toBe(1);
      expect(data.customerKycDocEvents).toBe(1);
      expect(data.vehicleDocEvents).toBe(1);
      expect(data.vaultDocEvents).toEqual({
        uploads: 1,
        downloads: 0,
        reviews: 0,
        archivesRestores: 1,
        deletions: 1,
      });
      expect(data.recentSensitiveActions.length).toBeGreaterThan(0);
    });
  });

  describe('Redaction, CSV Export Safety & Audit Immutability', () => {
    it('redacts secrets, tokens, Aadhaar, PAN, signed URLs and neutralizes CSV formula injection', async () => {
      // Persist via AuditService.record and legacy direct insert to test both write & read redaction
      await AuditService.record({
        action: 'CUSTOMER_DOC_UPLOAD',
        performedByUserId: staffUser._id.toString(),
        targetEntity: 'CustomerDocument',
        targetEntityId: 'doc-1',
        metadata: {
          password: 'PlainPassword123',
          refreshToken: 'secret-refresh-token',
          csrfToken: 'secret-csrf-xyz',
          signedUrl: 'https://s3.example.com/file.pdf?X-Amz-Signature=deadbeef',
          aadhaarNumber: '123456789012',
          panNumber: 'ABCDE1234F',
          storageKey: 'vault/secret/key.pdf',
          reason: '=CMD("calc.exe"), "quoted", line1\nline2',
        },
      });

      const listRes = await request(app)
        .get('/api/v1/audit/security')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      const rawJson = JSON.stringify(listRes.body.data.items[0]);
      expect(rawJson).not.toContain('PlainPassword123');
      expect(rawJson).not.toContain('secret-refresh-token');
      expect(rawJson).not.toContain('secret-csrf-xyz');
      expect(rawJson).not.toContain('deadbeef');
      expect(rawJson).not.toContain('123456789012');
      expect(rawJson).not.toContain('ABCDE1234F');
      expect(rawJson).not.toContain('vault/secret/key.pdf');
      expect(rawJson).toContain('XXXX-XXXX-9012');
      expect(rawJson).toContain('XXXXX1234X');

      const csvRes = await request(app)
        .get('/api/v1/audit/security/export')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.headers['content-disposition']).toMatch(
        /attachment; filename="autodesk-security-audit-.*\.csv"/,
      );
      expect(csvRes.text).not.toContain('PlainPassword123');
      expect(csvRes.text).not.toContain('123456789012');

      // Also verify direct formula-injection value in cell gets prefixed with '
      await AuditLog.create({
        action: 'AUTH_LOGIN_FAILURE',
        status: 'FAILURE',
        performedByUserId: 'anonymous',
        targetEntity: 'Auth',
        targetEntityId: '+SUM(1,2),"attack"',
      });
      const csvInject = await request(app)
        .get('/api/v1/audit/security/export?status=FAILURE')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvInject.status).toBe(200);
      expect(csvInject.text).toContain(`"'+SUM(1,2),""attack"""`);

      // Verify export created single non-recursive AUDIT_LOG_EXPORT entries
      const exportsLogged = await AuditLog.countDocuments({ action: 'AUDIT_LOG_EXPORT' });
      expect(exportsLogged).toBe(2);
    });

    it('rejects modification or deletion of existing audit records', async () => {
      const log = await AuditLog.create({
        action: 'OWNER_BOOTSTRAP',
        performedByUserId: adminUser._id.toString(),
        targetEntity: 'User',
        targetEntityId: adminUser._id.toString(),
      });

      await expect(
        AuditLog.updateOne({ _id: log._id }, { $set: { action: 'USER_UPDATE' } }),
      ).rejects.toThrow(/append-only/i);

      await expect(AuditLog.findOneAndDelete({ _id: log._id })).rejects.toThrow(/append-only/i);

      const httpDelete = await request(app)
        .delete(`/api/v1/audit/security/${log._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(httpDelete.status).toBe(404);

      const httpPatch = await request(app)
        .patch(`/api/v1/audit/security/${log._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'USER_UPDATE' });
      expect(httpPatch.status).toBe(404);
    });
  });
});
