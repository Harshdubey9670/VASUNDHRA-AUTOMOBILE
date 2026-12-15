import crypto from 'crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import type { S3Client } from '@aws-sdk/client-s3';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { issueTestAccessToken } from './helpers/issueTestToken.js';
import { PasswordService } from '../services/password.service.js';
import {
  S3CompatibleStorageService,
  StorageNotConfiguredError,
  storageService,
} from '../storage/s3Storage.js';
import { validateDocumentUpload } from '../utils/fileValidation.js';
import { sanitizeLogData, maskSensitiveString } from '../utils/logger.js';

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe('Module 06A: Real S3-Compatible Storage, Encryption & Upload Security Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    if (storageService.setSimulateFailure) {
      storageService.setSimulateFailure(false);
    }
    storageService.clearTestMemoryStore();
    await CustomerDocument.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Binary Magic-Byte, Extension, MIME, Size & SHA-256 Validation', () => {
    it('accepts valid PDF, JPEG, and PNG buffers with exact SHA-256 checksums', () => {
      const pdfResult = validateDocumentUpload({
        originalname: '../my aadhaar (scan).pdf',
        mimetype: 'application/pdf',
        size: VALID_PDF.length,
        buffer: VALID_PDF,
      } as Express.Multer.File);

      expect(pdfResult.mimeType).toBe('application/pdf');
      expect(pdfResult.extension).toBe('.pdf');
      expect(pdfResult.sanitizedFileName).toBe('my_aadhaar__scan_.pdf');
      expect(pdfResult.checksumSha256).toBe(
        crypto.createHash('sha256').update(VALID_PDF).digest('hex'),
      );

      const jpegResult = validateDocumentUpload({
        originalname: 'photo.jpg',
        mimetype: 'image/jpeg',
        size: VALID_JPEG.length,
        buffer: VALID_JPEG,
      } as Express.Multer.File);
      expect(jpegResult.mimeType).toBe('image/jpeg');
      expect(jpegResult.checksumSha256).toBe(
        crypto.createHash('sha256').update(VALID_JPEG).digest('hex'),
      );

      const pngResult = validateDocumentUpload({
        originalname: 'rc_scan.png',
        mimetype: 'image/png',
        size: VALID_PNG.length,
        buffer: VALID_PNG,
      } as Express.Multer.File);
      expect(pngResult.mimeType).toBe('image/png');
      expect(pngResult.checksumSha256).toBe(
        crypto.createHash('sha256').update(VALID_PNG).digest('hex'),
      );
    });

    it('rejects files with invalid magic bytes disguised as PDF/PNG/JPEG', () => {
      const fakeExecutable = Buffer.from('MZ\x90\x00#!/bin/sh\nrm -rf /');

      expect(() =>
        validateDocumentUpload({
          originalname: 'aadhaar.pdf',
          mimetype: 'application/pdf',
          size: fakeExecutable.length,
          buffer: fakeExecutable,
        } as Express.Multer.File),
      ).toThrow(/signature does not match/i);
    });

    it('rejects extension and binary/MIME mismatch (e.g. PDF bytes uploaded as .png)', () => {
      expect(() =>
        validateDocumentUpload({
          originalname: 'fake_photo.png',
          mimetype: 'image/png',
          size: VALID_PDF.length,
          buffer: VALID_PDF,
        } as Express.Multer.File),
      ).toThrow(/signature does not match/i);

      expect(() =>
        validateDocumentUpload({
          originalname: 'renamed_pdf.jpg',
          mimetype: 'application/pdf',
          size: VALID_PDF.length,
          buffer: VALID_PDF,
        } as Express.Multer.File),
      ).toThrow(/does not match declared file type/i);
    });

    it('rejects files exceeding 5 MB limit and empty files', () => {
      const tooLarge = Buffer.concat([VALID_PDF, Buffer.alloc(5 * 1024 * 1024)]);
      expect(() =>
        validateDocumentUpload({
          originalname: 'huge.pdf',
          mimetype: 'application/pdf',
          size: tooLarge.length,
          buffer: tooLarge,
        } as Express.Multer.File),
      ).toThrow(/5 MB maximum limit/i);

      expect(() =>
        validateDocumentUpload({
          originalname: 'empty.pdf',
          mimetype: 'application/pdf',
          size: 0,
          buffer: Buffer.alloc(0),
        } as Express.Multer.File),
      ).toThrow(/empty/i);
    });
  });

  describe('2. AWS SDK S3 Commands, AES256/KMS Encryption & Presigned URLs', () => {
    it('sends PutObjectCommand with ServerSideEncryption AES256 and verifies HeadBucket health check', async () => {
      const sentCommands: Array<{ constructor: { name: string }; input: Record<string, unknown> }> =
        [];

      const mockS3Client = {
        send: vi.fn(
          async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
            sentCommands.push(cmd);
            if (cmd.constructor.name === 'PutObjectCommand') {
              return { ETag: '"etag-123"', ServerSideEncryption: 'AES256' };
            }
            if (cmd.constructor.name === 'HeadBucketCommand') {
              return {};
            }
            return {};
          },
        ),
      } as unknown as S3Client;

      const mockPresigner = vi.fn(async (_client, command, opts) => {
        const input = (command as { input: Record<string, unknown> }).input;
        return `https://autodesk-private.s3.ap-south-1.amazonaws.com/${String(input.Key)}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=${String(opts?.expiresIn)}&X-Amz-Signature=deadbeef`;
      });

      const s3 = new S3CompatibleStorageService({
        nodeEnv: 'production',
        provider: 's3',
        region: 'ap-south-1',
        bucket: 'autodesk-private',
        accessKeyId: 'AKIAEXAMPLE123',
        secretAccessKey: 'secret-example-key',
        sseMode: 'AES256',
        s3Client: mockS3Client,
        presigner: mockPresigner as typeof import('@aws-sdk/s3-request-presigner').getSignedUrl,
      });

      const validation = s3.validateConfiguration();
      expect(validation.valid).toBe(true);
      expect(validation.configured).toBe(true);

      const uploadRes = await s3.uploadFile({
        storageKey: 'customers/c1/aadhaar.pdf',
        buffer: VALID_PDF,
        mimeType: 'application/pdf',
        isEncrypted: true,
        metadata: { checksum: 'abc123' },
      });

      expect(uploadRes.serverSideEncryption).toBe('AES256');
      expect(uploadRes.etag).toBe('"etag-123"');
      expect(sentCommands[0]?.constructor.name).toBe('PutObjectCommand');
      expect(sentCommands[0]?.input).toMatchObject({
        Bucket: 'autodesk-private',
        Key: 'customers/c1/aadhaar.pdf',
        ContentType: 'application/pdf',
        ServerSideEncryption: 'AES256',
      });

      // Health check triggers real HeadBucketCommand
      const health = await s3.checkHealth();
      expect(health.status).toBe('ready');
      expect(health.mode).toBe('s3_sdk');
      expect(sentCommands[1]?.constructor.name).toBe('HeadBucketCommand');

      // Presigned download enforces short expiry & attachment disposition
      const signedUrl = await s3.getPresignedDownloadUrl(
        'customers/c1/aadhaar.pdf',
        900,
        'my aadhaar.pdf',
      );
      expect(signedUrl).toContain('X-Amz-Expires=900');
      expect(mockPresigner).toHaveBeenCalledTimes(1);
      const getObjCmd = mockPresigner.mock.calls[0]?.[1] as { input: Record<string, unknown> };
      expect(getObjCmd.input.ResponseContentDisposition).toBe(
        'attachment; filename="my_aadhaar.pdf"',
      );
    });

    it('supports aws:kms encryption with SSEKMSKeyId and rejects invalid KMS / R2 configurations', async () => {
      const sentCommands: Array<{ input: Record<string, unknown> }> = [];
      const mockS3Client = {
        send: vi.fn(async (cmd: { input: Record<string, unknown> }) => {
          sentCommands.push(cmd);
          return { ServerSideEncryption: 'aws:kms', ETag: '"kms-1"' };
        }),
      } as unknown as S3Client;

      const kmsStorage = new S3CompatibleStorageService({
        nodeEnv: 'production',
        provider: 's3',
        region: 'ap-south-1',
        bucket: 'autodesk-kms-vault',
        accessKeyId: 'AKIAEXAMPLE123',
        secretAccessKey: 'secret-example-key',
        sseMode: 'aws:kms',
        kmsKeyId: 'arn:aws:kms:ap-south-1:123456789012:key/autodesk-key',
        s3Client: mockS3Client,
      });

      expect(kmsStorage.validateConfiguration().valid).toBe(true);
      await kmsStorage.uploadFile({
        storageKey: 'customers/c1/pan.pdf',
        buffer: VALID_PDF,
        mimeType: 'application/pdf',
      });
      expect(sentCommands[0]?.input).toMatchObject({
        ServerSideEncryption: 'aws:kms',
        SSEKMSKeyId: 'arn:aws:kms:ap-south-1:123456789012:key/autodesk-key',
      });

      // Missing KMS key fails validation
      const missingKms = new S3CompatibleStorageService({
        nodeEnv: 'production',
        provider: 's3',
        bucket: 'autodesk-kms-vault',
        accessKeyId: 'AKIAEXAMPLE123',
        secretAccessKey: 'secret-example-key',
        sseMode: 'aws:kms',
        s3Client: mockS3Client,
      });
      expect(missingKms.validateConfiguration().valid).toBe(false);
      expect(missingKms.validateConfiguration().errors[0]).toContain('STORAGE_KMS_KEY_ID');

      // Cloudflare R2 without endpoint or with aws:kms rejected
      const badR2 = new S3CompatibleStorageService({
        nodeEnv: 'production',
        provider: 'r2',
        bucket: 'autodesk-r2',
        accessKeyId: 'r2-key',
        secretAccessKey: 'r2-secret',
        sseMode: 'aws:kms',
      });
      const r2Validation = badR2.validateConfiguration();
      expect(r2Validation.valid).toBe(false);
      expect(r2Validation.errors.join(' ')).toContain('STORAGE_ENDPOINT');
      expect(r2Validation.errors.join(' ')).toContain('Cloudflare R2');
    });

    it('strictly isolates test in-memory storage and refuses uploads when credentials are missing in development/production', async () => {
      const devUnconfigured = new S3CompatibleStorageService({
        nodeEnv: 'development',
        provider: 's3',
        bucket: 'autodesk-private',
        accessKeyId: '',
        secretAccessKey: '',
      });

      const health = await devUnconfigured.checkHealth();
      expect(health.status).toBe('not_configured');

      await expect(
        devUnconfigured.uploadFile({
          storageKey: 'customers/c1/test.pdf',
          buffer: VALID_PDF,
          mimeType: 'application/pdf',
        }),
      ).rejects.toThrow(StorageNotConfiguredError);

      await expect(
        devUnconfigured.getPresignedDownloadUrl('customers/c1/test.pdf', 900),
      ).rejects.toThrow(StorageNotConfiguredError);

      // setSimulateFailure forbidden outside NODE_ENV=test
      expect(() => devUnconfigured.setSimulateFailure(true)).toThrow(/NODE_ENV=test/);
    });

    it('redacts signed URLs and AWS query signatures from logs', () => {
      const rawUrl =
        'https://bucket.s3.ap-south-1.amazonaws.com/key.pdf?X-Amz-Credential=AKIASECRET&X-Amz-Signature=0123456789abcdef';
      const maskedStr = maskSensitiveString(`Download URL: ${rawUrl}`);
      expect(maskedStr).toContain('X-Amz-Credential=[REDACTED]');
      expect(maskedStr).toContain('X-Amz-Signature=[REDACTED]');
      expect(maskedStr).not.toContain('0123456789abcdef');

      const sanitized = sanitizeLogData({
        downloadUrl: rawUrl,
        kmsKeyId: 'arn:aws:kms:secret-key',
        storageKey: 'customers/c1/file.pdf',
      }) as Record<string, unknown>;
      expect(sanitized.downloadUrl).toBe('[REDACTED]');
      expect(sanitized.kmsKeyId).toBe('[REDACTED]');
      expect(sanitized.storageKey).toBe('customers/c1/file.pdf');
    });
  });

  describe('3. End-to-End API Integration: Upload Security, Cleanup & IDOR Prevention', () => {
    let staffToken: string;
    let customerAId: string;
    let customerBId: string;

    beforeEach(async () => {
      const passwordHash = await PasswordService.hashPassword('Pass@123456');
      const staff = await User.create({
        name: 'Vault Staff',
        email: 'vaultstaff@autodesk.in',
        phone: '9876543210',
        passwordHash,
        role: 'STAFF',
        status: 'ACTIVE',
      });
      staffToken = await issueTestAccessToken({
        userId: staff._id.toString(),
        role: 'STAFF',
        tokenFamilyId: 'fam-vault-test',
        branch: 'Sultanpur Central',
      });

      const custA = await Customer.create({
        customerCode: 'CUST-20261215-0001',
        fullName: 'Customer Alpha',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876500001',
        address: { district: 'Sultanpur', state: 'Uttar Pradesh', pincode: '228001' },
        kycStatus: 'NOT_STARTED',
        createdBy: staff._id,
      });
      const custB = await Customer.create({
        customerCode: 'CUST-20261215-0002',
        fullName: 'Customer Beta',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876500002',
        address: { district: 'Sultanpur', state: 'Uttar Pradesh', pincode: '228001' },
        kycStatus: 'NOT_STARTED',
        createdBy: staff._id,
      });
      customerAId = custA._id.toString();
      customerBId = custB._id.toString();
    });

    it('accepts valid JPEG upload, computes real SHA-256, and stores actual bytes in isolated test storage', async () => {
      const res = await request(app)
        .post(`/api/v1/customers/${customerAId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PASSPORT_PHOTO')
        .attach('file', VALID_JPEG, 'photo.jpg');

      expect(res.status).toBe(201);
      expect(res.body.data.checksum).toBe(
        crypto.createHash('sha256').update(VALID_JPEG).digest('hex'),
      );

      const docInDb = await CustomerDocument.findById(res.body.data.id);
      expect(docInDb).toBeTruthy();
      const storedBytes = await storageService.getFileBuffer(docInDb!.storageKey);
      expect(storedBytes.equals(VALID_JPEG)).toBe(true);
    });

    it('rejects binary signature mismatch via customer upload API (script pretending to be PDF)', async () => {
      const maliciousPayload = Buffer.from('#!/bin/bash\necho pwned');
      const res = await request(app)
        .post(`/api/v1/customers/${customerAId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PAN')
        .attach('file', maliciousPayload, 'pan_fake.pdf');

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/signature does not match/i);
    });

    it('cleans up uploaded S3 object if database record creation fails after upload', async () => {
      const deleteSpy = vi.spyOn(storageService, 'deleteFile');
      vi.spyOn(CustomerDocument, 'create').mockRejectedValueOnce(
        new Error('Simulated DB write failure'),
      );

      const res = await request(app)
        .post(`/api/v1/customers/${customerAId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PASSPORT_PHOTO')
        .attach('file', VALID_PNG, 'avatar.png');

      expect(res.status).toBe(500);
      expect(deleteSpy).toHaveBeenCalledTimes(1);
    });

    it('blocks unauthenticated downloads and prevents IDOR cross-customer downloads', async () => {
      const uploadRes = await request(app)
        .post(`/api/v1/customers/${customerAId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'AADHAAR')
        .attach('file', VALID_PDF, 'aadhaar.pdf');
      expect(uploadRes.status).toBe(201);
      const docId = uploadRes.body.data.id;

      // Unauthenticated -> 401
      const unauthRes = await request(app).get(
        `/api/v1/customers/${customerAId}/documents/${docId}/download`,
      );
      expect(unauthRes.status).toBe(401);

      // Cross-customer IDOR attempt -> 404
      const idorRes = await request(app)
        .get(`/api/v1/customers/${customerBId}/documents/${docId}/download`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(idorRes.status).toBe(404);
    });
  });
});
