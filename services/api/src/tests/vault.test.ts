import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { VehicleDocument } from '../models/vehicleDocument.model.js';
import { VaultDocument } from '../models/vaultDocument.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';
import { storageService } from '../storage/s3Storage.js';

const PDF_MAGIC = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
const PNG_MAGIC = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('Module 06B: Centralized Document Vault Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  let customerA: InstanceType<typeof Customer>;
  let customerB: InstanceType<typeof Customer>;
  let vehicleA: InstanceType<typeof VehicleInventory>;

  beforeEach(async () => {
    await VaultDocument.deleteMany({});
    await CustomerDocument.deleteMany({});
    await VehicleDocument.deleteMany({});
    await VehicleInventory.deleteMany({});
    await Customer.deleteMany({});
    await AuditLog.deleteMany({});
    await User.deleteMany({});

    if (storageService.setSimulateFailure) {
      storageService.setSimulateFailure(false);
    }

    const passwordHash = await PasswordService.hashPassword('VaultPass123!@#');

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
      tokenFamilyId: 'vault-admin',
      branch: 'Sultanpur Central',
    });

    managerToken = TokenService.generateAccessToken({
      userId: managerUser._id.toString(),
      role: 'MANAGER',
      tokenFamilyId: 'vault-manager',
      branch: 'Sultanpur Central',
    });

    staffToken = TokenService.generateAccessToken({
      userId: staffUser._id.toString(),
      role: 'STAFF',
      tokenFamilyId: 'vault-staff',
      branch: 'Sultanpur Central',
    });

    customerA = await Customer.create({
      customerCode: 'CUST-202604-0001',
      fullName: 'Ramesh Verma',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876500001',
      address: {
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      kycStatus: 'PENDING',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    customerB = await Customer.create({
      customerCode: 'CUST-202604-0002',
      fullName: 'Suresh Tiwari',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876500002',
      address: {
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      kycStatus: 'PENDING',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    vehicleA = await VehicleInventory.create({
      vehicleCode: 'VEH-2026-0001',
      vehicleModelId: new mongoose.Types.ObjectId(),
      supplierId: new mongoose.Types.ObjectId(),
      chassisNumber: 'CHSULTANPUR9001',
      colour: 'Yellow',
      purchaseDate: new Date('2026-03-01'),
      purchasePrice: 120000,
      landedCost: 122000,
      receivedBy: adminUser._id,
      createdBy: adminUser._id,
    });
  });

  describe('Uploads, Magic-Byte Security & Duplicate Handling', () => {
    it('accepts valid PDF, PNG, and JPEG uploads with server codes & checksums and omits raw storageKey', async () => {
      const pdfRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${managerToken}`)
        .field('category', 'DEALERSHIP_LICENSE')
        .field('subType', 'Trade Certificate')
        .field('tags', 'sultanpur, trade, rto')
        .field('expiresAt', new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString())
        .attach('file', PDF_MAGIC, {
          filename: 'trade-license.pdf',
          contentType: 'application/pdf',
        });

      expect(pdfRes.status).toBe(201);
      expect(pdfRes.body.data.documentCode).toMatch(/^DOC-\d{8}-[A-F0-9]{6}$/);
      expect(pdfRes.body.data.source).toBe('VAULT');
      expect(pdfRes.body.data.category).toBe('DEALERSHIP_LICENSE');
      expect(pdfRes.body.data.tags).toEqual(['sultanpur', 'trade', 'rto']);
      expect(pdfRes.body.data.checksum).toMatch(/^[a-f0-9]{64}$/);
      expect(pdfRes.body.data.storageKey).toBeUndefined();

      const pngRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${staffToken}`)
        .field('category', 'INSURANCE_POLICY')
        .field('customerId', customerA._id.toString())
        .attach('file', PNG_MAGIC, {
          filename: 'policy-scan.png',
          contentType: 'image/png',
        });
      expect(pngRes.status).toBe(201);
      expect(pngRes.body.data.linkedCustomer?.customerCode).toBe('CUST-202604-0001');

      const jpegRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${staffToken}`)
        .field('category', 'GST_CERTIFICATE')
        .attach('file', JPEG_MAGIC, {
          filename: 'gst-cert.jpg',
          contentType: 'image/jpeg',
        });
      expect(jpegRes.status).toBe(201);

      const uploadAudits = await AuditLog.find({ action: 'VAULT_DOC_UPLOAD' });
      expect(uploadAudits.length).toBe(3);
    });

    it('rejects invalid file extensions, spoofed magic bytes, and files over 5 MB', async () => {
      const txtRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'OTHER')
        .attach('file', Buffer.from('plain text payload'), {
          filename: 'notes.txt',
          contentType: 'text/plain',
        });
      expect(txtRes.status).toBe(400);

      const spoofedExe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00evil');
      const magicRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'OTHER')
        .attach('file', spoofedExe, {
          filename: 'malware.png',
          contentType: 'image/png',
        });
      expect(magicRes.status).toBe(400);

      const oversized = Buffer.concat([PDF_MAGIC, Buffer.alloc(6 * 1024 * 1024)]);
      const bigRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'OTHER')
        .attach('file', oversized, {
          filename: 'huge.pdf',
          contentType: 'application/pdf',
        });
      expect(bigRes.status).toBe(400);
    });

    it('creates zero DB records when storage fails and deletes S3 object on DB write failure', async () => {
      storageService.setSimulateFailure?.(true);
      const s3FailRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'GST_CERTIFICATE')
        .attach('file', PDF_MAGIC, {
          filename: 's3-down.pdf',
          contentType: 'application/pdf',
        });
      expect(s3FailRes.status).toBe(500);
      expect(await VaultDocument.countDocuments()).toBe(0);

      storageService.setSimulateFailure?.(false);
      const deleteSpy = vi.spyOn(storageService, 'deleteFile');
      const createSpy = vi
        .spyOn(VaultDocument, 'create')
        .mockRejectedValueOnce(new Error('Simulated MongoDB failure'));

      const dbFailRes = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'GST_CERTIFICATE')
        .attach('file', PDF_MAGIC, {
          filename: 'db-down.pdf',
          contentType: 'application/pdf',
        });
      expect(dbFailRes.status).toBe(500);
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(await VaultDocument.countDocuments()).toBe(0);

      createSpy.mockRestore();
      deleteSpy.mockRestore();
    });

    it('detects duplicate SHA-256 files across vault and allows explicit allowDuplicate override', async () => {
      const first = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'BANK_AGREEMENT')
        .attach('file', PDF_MAGIC, {
          filename: 'agreement-v1.pdf',
          contentType: 'application/pdf',
        });
      expect(first.status).toBe(201);

      const dup = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'BANK_AGREEMENT')
        .attach('file', PDF_MAGIC, {
          filename: 'agreement-copy.pdf',
          contentType: 'application/pdf',
        });
      expect(dup.status).toBe(409);

      const override = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'BANK_AGREEMENT')
        .field('allowDuplicate', 'true')
        .attach('file', PDF_MAGIC, {
          filename: 'agreement-copy.pdf',
          contentType: 'application/pdf',
        });
      expect(override.status).toBe(201);
    });
  });

  describe('Unified Search across Vault, Customer KYC, and Vehicle Documents', () => {
    it('aggregates Customer KYC, Vehicle Docs, and Vault Docs without duplicating storage keys or IDs', async () => {
      // Existing Customer KYC upload via Customer API
      const kycUpload = await request(app)
        .post(`/api/v1/customers/${customerA._id.toString()}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PAN')
        .attach('file', PNG_MAGIC, {
          filename: 'ramesh-pan.png',
          contentType: 'image/png',
        });
      expect(kycUpload.status).toBe(201);
      const kycId = kycUpload.body.data.id;

      // Existing Vehicle document upload via Inventory API
      const vehUpload = await request(app)
        .post(`/api/v1/inventory/vehicles/${vehicleA._id.toString()}/documents`)
        .set('Authorization', `Bearer ${managerToken}`)
        .field('documentType', 'PURCHASE_INVOICE')
        .attach('file', JPEG_MAGIC, {
          filename: 'bajaj-invoice.jpg',
          contentType: 'image/jpeg',
        });
      expect(vehUpload.status).toBe(201);
      const vehDocId = vehUpload.body.data.id;

      // Direct Vault upload expiring soon
      const vaultUpload = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'DEALERSHIP_LICENSE')
        .field('expiresAt', new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
        .attach('file', PDF_MAGIC, {
          filename: 'sultanpur-permit.pdf',
          contentType: 'application/pdf',
        });
      expect(vaultUpload.status).toBe(201);

      const summaryRes = await request(app)
        .get('/api/v1/vault/documents/summary')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.data.totalDocuments).toBe(3);
      expect(summaryRes.body.data.pendingReviews).toBe(3);
      expect(summaryRes.body.data.expiringDocuments).toBe(1);

      // Unified listing includes all 3 with preserved IDs
      const listRes = await request(app)
        .get('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.total).toBe(3);
      const ids = listRes.body.data.items.map((item: { id: string }) => item.id);
      expect(ids).toContain(kycId);
      expect(ids).toContain(vehDocId);
      expect(ids).toContain(vaultUpload.body.data.id);

      // Filter by linked customer search string
      const searchCust = await request(app)
        .get('/api/v1/vault/documents?search=Ramesh')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(searchCust.status).toBe(200);
      expect(searchCust.body.data.total).toBe(1);
      expect(searchCust.body.data.items[0].source).toBe('CUSTOMER_KYC');

      // Filter by vehicle source & chassis search
      const searchVeh = await request(app)
        .get('/api/v1/vault/documents?source=VEHICLE_RECORD&search=CHSULTANPUR9001')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(searchVeh.status).toBe(200);
      expect(searchVeh.body.data.total).toBe(1);
      expect(searchVeh.body.data.items[0].id).toBe(vehDocId);

      // Filter expiringWithinDays + pagination
      const expRes = await request(app)
        .get('/api/v1/vault/documents?expiringWithinDays=15&page=1&limit=1')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(expRes.status).toBe(200);
      expect(expRes.body.data.total).toBe(1);
      expect(expRes.body.data.items[0].documentCode).toBe(vaultUpload.body.data.documentCode);
    });
  });

  describe('Review, Archive, Restore, Permanent Deletion, RBAC & IDOR', () => {
    it('enforces RBAC on review, archive/restore, permanent delete and rejects unauthenticated requests', async () => {
      const uploaded = await request(app)
        .post('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('category', 'INSURANCE_POLICY')
        .field('customerId', customerA._id.toString())
        .attach('file', PDF_MAGIC, {
          filename: 'ramesh-insurance.pdf',
          contentType: 'application/pdf',
        });
      expect(uploaded.status).toBe(201);
      const docId = uploaded.body.data.id;

      // Unauthenticated -> 401
      const unauth = await request(app).get(`/api/v1/vault/documents/${docId}`);
      expect(unauth.status).toBe(401);

      // Cross-customer IDOR attempt -> 403
      const idorDetail = await request(app)
        .get(`/api/v1/vault/documents/${docId}?customerId=${customerB._id.toString()}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(idorDetail.status).toBe(403);

      const idorDownload = await request(app)
        .get(`/api/v1/vault/documents/${docId}/download?customerId=${customerB._id.toString()}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(idorDownload.status).toBe(403);

      // Authorized presigned download with expiry and safe audit log
      const dl = await request(app)
        .get(`/api/v1/vault/documents/${docId}/download?customerId=${customerA._id.toString()}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(dl.status).toBe(200);
      expect(dl.body.data.downloadUrl).toContain('expires=');
      expect(dl.body.data.expiresInSeconds).toBeGreaterThan(0);

      const dlAudit = await AuditLog.findOne({ action: 'VAULT_DOC_DOWNLOAD' });
      expect(dlAudit).toBeTruthy();
      expect(JSON.stringify(dlAudit?.metadata || {})).not.toContain(dl.body.data.downloadUrl);

      // STAFF cannot review -> 403
      const staffReview = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: 'APPROVED' });
      expect(staffReview.status).toBe(403);

      // MANAGER rejecting without remarks -> 422
      const badReject = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'REJECTED' });
      expect(badReject.status).toBe(422);

      // MANAGER rejects then approves -> check reviewHistory grows
      const rejectRes = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'REJECTED', remarks: 'Blurry signature scan' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.documentStatus).toBe('REJECTED');
      expect(rejectRes.body.data.rejectionReason).toBe('Blurry signature scan');

      const approveRes = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'APPROVED', remarks: 'Verified clear copy' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.reviewHistory.length).toBe(2);

      // STAFF cannot archive -> 403
      const staffArchive = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/archive`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ reason: 'Try archive' });
      expect(staffArchive.status).toBe(403);

      // MANAGER can archive; blocks downloads and active listing
      const archiveRes = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/archive`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ reason: 'Expired fiscal cycle' });
      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.data.isArchived).toBe(true);

      const activeList = await request(app)
        .get('/api/v1/vault/documents')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(activeList.body.data.total).toBe(0);

      const archivedList = await request(app)
        .get('/api/v1/vault/documents?archivedFilter=ARCHIVED')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(archivedList.body.data.total).toBe(1);

      const dlArchived = await request(app)
        .get(`/api/v1/vault/documents/${docId}/download`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dlArchived.status).toBe(400);

      // Restore makes active again
      const restoreRes = await request(app)
        .patch(`/api/v1/vault/documents/${docId}/restore`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({});
      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.data.isArchived).toBe(false);

      // STAFF and MANAGER cannot permanently delete -> 403
      const staffDelete = await request(app)
        .delete(`/api/v1/vault/documents/${docId}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(staffDelete.status).toBe(403);

      const managerDelete = await request(app)
        .delete(`/api/v1/vault/documents/${docId}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(managerDelete.status).toBe(403);

      // ADMIN permanent delete cleans both DB & S3
      const storedBefore = await VaultDocument.findById(docId);
      const storageKey = storedBefore!.storageKey;
      const headBefore = await storageService.headObject(storageKey);
      expect(headBefore.exists).toBe(true);

      const adminDelete = await request(app)
        .delete(`/api/v1/vault/documents/${docId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDelete.status).toBe(200);
      expect(await VaultDocument.findById(docId)).toBeNull();
      const headAfter = await storageService.headObject(storageKey);
      expect(headAfter.exists).toBe(false);

      const deleteAudit = await AuditLog.findOne({ action: 'VAULT_DOC_DELETE' });
      expect(deleteAudit).toBeTruthy();
    });

    it('supports reviewing & archiving Customer KYC docs via Vault while hiding archived docs from customer KYC list', async () => {
      const kycUpload = await request(app)
        .post(`/api/v1/customers/${customerA._id.toString()}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'AADHAAR')
        .attach('file', PDF_MAGIC, {
          filename: 'aadhaar.pdf',
          contentType: 'application/pdf',
        });
      expect(kycUpload.status).toBe(201);
      const kycDocId = kycUpload.body.data.id;

      const reviewKyc = await request(app)
        .patch(`/api/v1/vault/documents/${kycDocId}/status?source=CUSTOMER_KYC`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'APPROVED', remarks: 'Verified via Vault' });
      expect(reviewKyc.status).toBe(200);
      expect(reviewKyc.body.data.documentStatus).toBe('APPROVED');

      const archiveKyc = await request(app)
        .patch(`/api/v1/vault/documents/${kycDocId}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ source: 'CUSTOMER_KYC', reason: 'Replaced' });
      expect(archiveKyc.status).toBe(200);

      // Existing Customer KYC endpoint excludes archived documents
      const custDocsRes = await request(app)
        .get(`/api/v1/customers/${customerA._id.toString()}/documents`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(custDocsRes.status).toBe(200);
      expect(custDocsRes.body.data.length).toBe(0);
    });
  });
});
