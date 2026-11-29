import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';
import { storageService } from '../storage/s3Storage.js';

describe('Module 02: Customer Registry & KYC Processing Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  beforeEach(async () => {
    await CustomerDocument.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});

    if (storageService.setSimulateFailure) {
      storageService.setSimulateFailure(false);
    }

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

  const validCustomerPayload = {
    fullName: 'Ramesh Chandra Verma',
    customerType: 'INDIVIDUAL',
    primaryPhone: '9876543210',
    alternatePhone: '9876543219',
    email: 'ramesh.verma@example.com',
    occupation: 'Farmer & Transport Operator',
    fatherOrGuardianName: 'Late Ram Dulare Verma',
    dateOfBirth: '1985-06-15',
    address: {
      houseOrVillage: 'Village Hasanpur',
      postOffice: 'Kurwar',
      district: 'Sultanpur',
      state: 'Uttar Pradesh',
      pincode: '228155',
      addressType: 'PRESENT',
    },
    aadhaarLastFour: '7890',
    panNumber: 'ABCDE1234F',
    consentGiven: true,
    consentPurpose: 'Vehicle purchase & KYC verification for e-rickshaw financing',
  };

  /* -------------------------------------------------------------------------- */
  /* Customer Registration & Validation Scenarios                               */
  /* -------------------------------------------------------------------------- */
  describe('Customer Registration & Data Safety', () => {
    it('allows STAFF to create customer with server-generated unique code and masked identity numbers', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send(validCustomerPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe('Ramesh Chandra Verma');
      expect(res.body.data.customerCode).toMatch(/^CUST-\d{8}-[A-F0-9]{4}$/);
      expect(res.body.data.kycStatus).toBe('NOT_STARTED');

      // Verify database stored masked values
      const dbCustomer = await Customer.findOne({ customerCode: res.body.data.customerCode });
      expect(dbCustomer).toBeDefined();
      expect(dbCustomer!.aadhaarLastFour).toBe('7890');
      expect(dbCustomer!.panNumberMasked).toBe('ABCDE****F');
      expect((dbCustomer as unknown as Record<string, unknown>).panNumber).toBeUndefined(); // Raw PAN must not be in model
    });

    it('rejects customer creation if primary phone is not a valid 10-digit Indian mobile number', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          primaryPhone: '1234567890', // Starts with 1 (invalid)
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it('rejects registration if alternate phone is identical to primary phone', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          primaryPhone: '9876543210',
          alternatePhone: '9876543210',
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it('rejects BUSINESS customer creation without a business name', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          customerType: 'BUSINESS',
          businessName: '',
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it('prevents client from tampering with customerCode or kycStatus during creation', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          customerCode: 'HACKED-CODE-001',
          kycStatus: 'VERIFIED',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.customerCode).toMatch(/^CUST-\d{8}-[A-F0-9]{4}$/);
      expect(res.body.data.customerCode).not.toBe('HACKED-CODE-001');
      expect(res.body.data.kycStatus).toBe('NOT_STARTED');
    });

    it('detects duplicate primary phone and returns 409 Conflict when allowDuplicatePhone is false', async () => {
      await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send(validCustomerPayload);

      // Attempt second registration with same phone
      const duplicateRes = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          fullName: 'Another Customer With Same Phone',
          email: 'different@example.com',
        });

      expect(duplicateRes.status).toBe(409);
      expect(duplicateRes.body.error.message).toContain('already exists');
    });

    it('allows duplicate primary phone when allowDuplicatePhone is explicitly true', async () => {
      await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send(validCustomerPayload);

      const allowedRes = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          ...validCustomerPayload,
          fullName: 'Second Family Member',
          allowDuplicatePhone: true,
        });

      expect(allowedRes.status).toBe(201);
      expect(allowedRes.body.data.fullName).toBe('Second Family Member');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* Customer Search, Filtering, and Pagination Scenarios                       */
  /* -------------------------------------------------------------------------- */
  describe('Customer Listing & Search', () => {
    beforeEach(async () => {
      await Customer.create([
        {
          customerCode: 'CUST-20261101-AAAA',
          fullName: 'Suresh Kumar Yadav',
          customerType: 'INDIVIDUAL',
          primaryPhone: '9876500001',
          address: {
            pincode: '228001',
            city: 'Sultanpur',
            district: 'Sultanpur',
            state: 'Uttar Pradesh',
          },
          kycStatus: 'VERIFIED',
          createdBy: adminUser._id,
          isArchived: false,
        },
        {
          customerCode: 'CUST-20261101-BBBB',
          fullName: 'Awadh E-Rickshaw Logistics',
          customerType: 'BUSINESS',
          businessName: 'Awadh E-Rickshaw Logistics',
          primaryPhone: '9876500002',
          address: {
            pincode: '228001',
            city: 'Sultanpur',
            district: 'Sultanpur',
            state: 'Uttar Pradesh',
          },
          kycStatus: 'PENDING',
          createdBy: adminUser._id,
          isArchived: false,
        },
        {
          customerCode: 'CUST-20261101-CCCC',
          fullName: 'Mohd Tariq Khan',
          customerType: 'INDIVIDUAL',
          primaryPhone: '9876500003',
          address: {
            pincode: '228155',
            city: 'Sultanpur',
            district: 'Sultanpur',
            state: 'Uttar Pradesh',
          },
          kycStatus: 'NOT_STARTED',
          createdBy: adminUser._id,
          isArchived: true, // Archived
        },
      ]);
    });

    it('lists active customers and excludes archived records by default', async () => {
      const res = await request(app)
        .get('/api/v1/customers')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(2);
      const codes = res.body.data.map((c: { customerCode: string }) => c.customerCode);
      expect(codes).toContain('CUST-20261101-AAAA');
      expect(codes).toContain('CUST-20261101-BBBB');
      expect(codes).not.toContain('CUST-20261101-CCCC');
    });

    it('filters customers by customerType', async () => {
      const res = await request(app)
        .get('/api/v1/customers?customerType=BUSINESS')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].customerType).toBe('BUSINESS');
      expect(res.body.data[0].businessName).toBe('Awadh E-Rickshaw Logistics');
    });

    it('filters customers by kycStatus', async () => {
      const res = await request(app)
        .get('/api/v1/customers?kycStatus=VERIFIED')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].fullName).toBe('Suresh Kumar Yadav');
    });

    it('searches by name, phone, or code', async () => {
      const res = await request(app)
        .get('/api/v1/customers?search=9876500002')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].fullName).toBe('Awadh E-Rickshaw Logistics');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* Profile Update & Archiving Scenarios                                       */
  /* -------------------------------------------------------------------------- */
  describe('Customer Profile Updates & Archival Control', () => {
    let customerId: string;

    beforeEach(async () => {
      const cust = await Customer.create({
        customerCode: 'CUST-20261101-1111',
        fullName: 'Pradeep Pandey',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876511111',
        address: {
          pincode: '228001',
          city: 'Sultanpur',
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
        },
        kycStatus: 'NOT_STARTED',
        createdBy: adminUser._id,
        isArchived: false,
      });
      customerId = cust._id.toString();
    });

    it('allows STAFF to update customer contact and address details', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          occupation: 'Commercial Auto Driver',
          address: {
            street: 'Station Road',
            pincode: '228001',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const detail = await request(app)
        .get(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(detail.body.data.occupation).toBe('Commercial Auto Driver');
      expect(detail.body.data.address.street).toBe('Station Road');
    });

    it('forbids STAFF and MANAGER from archiving customers (Admin only)', async () => {
      const staffRes = await request(app)
        .patch(`/api/v1/customers/${customerId}/archive`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(staffRes.status).toBe(403);

      const managerRes = await request(app)
        .patch(`/api/v1/customers/${customerId}/archive`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(managerRes.status).toBe(403);
    });

    it('allows ADMIN to archive customer', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}/archive`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const dbCustomer = await Customer.findById(customerId);
      expect(dbCustomer!.isArchived).toBe(true);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* KYC Status Review Scenarios                                                */
  /* -------------------------------------------------------------------------- */
  describe('KYC Status Review Workflow', () => {
    let customerId: string;

    beforeEach(async () => {
      const cust = await Customer.create({
        customerCode: 'CUST-20261101-2222',
        fullName: 'Ram Naresh Tiwari',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876522222',
        address: {
          pincode: '228001',
          city: 'Sultanpur',
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
        },
        kycStatus: 'PENDING',
        createdBy: staffUser._id,
        isArchived: false,
      });
      customerId = cust._id.toString();
    });

    it('forbids STAFF from reviewing or approving customer KYC', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}/kyc-status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          kycStatus: 'VERIFIED',
          remarks: 'Reviewed all documents',
        });

      expect(res.status).toBe(403);
    });

    it('allows MANAGER to verify KYC', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}/kyc-status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          kycStatus: 'VERIFIED',
          remarks: 'Aadhaar and PAN successfully verified against original documents',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.kycStatus).toBe('VERIFIED');

      const detail = await request(app)
        .get(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(detail.body.data.kycReviewedBy.name).toBe('Branch Manager');
      expect(detail.body.data.kycRemarks).toContain('Aadhaar and PAN');
      expect(detail.body.data.kycCompletedAt).toBeDefined();
    });

    it('requires mandatory remarks when rejecting KYC', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}/kyc-status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          kycStatus: 'REJECTED',
          remarks: '', // Missing explanation
        });

      expect(res.status).toBe(422);
    });

    it('allows rejecting KYC with valid remarks', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerId}/kyc-status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          kycStatus: 'REJECTED',
          remarks: 'Address proof does not match stated residential address',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.kycStatus).toBe('REJECTED');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* Document Upload, Checksum, and Private Storage                             */
  /* -------------------------------------------------------------------------- */
  describe('Document Upload & Storage Security', () => {
    let customerId: string;

    beforeEach(async () => {
      const cust = await Customer.create({
        customerCode: 'CUST-20261101-3333',
        fullName: 'Manoj Kumar Gupta',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876533333',
        address: {
          pincode: '228001',
          city: 'Sultanpur',
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
        },
        kycStatus: 'NOT_STARTED',
        createdBy: staffUser._id,
        isArchived: false,
      });
      customerId = cust._id.toString();
    });

    it('allows STAFF to upload identity document and auto-transitions customer KYC from NOT_STARTED to PENDING', async () => {
      const dummyPdf = Buffer.from('%PDF-1.4 sample pdf document content for kyc');

      const res = await request(app)
        .post(`/api/v1/customers/${customerId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'AADHAAR')
        .attach('file', dummyPdf, 'aadhaar_card.pdf');

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.documentType).toBe('AADHAAR');
      expect(res.body.data.checksum).toMatch(/^[a-f0-9]{64}$/); // SHA-256
      expect(res.body.data.documentStatus).toBe('UPLOADED');

      // Check customer KYC auto-transitioned
      const updatedCust = await Customer.findById(customerId);
      expect(updatedCust!.kycStatus).toBe('PENDING');
    });

    it('rejects uploads with forbidden MIME types like executable or plain text', async () => {
      const textBuffer = Buffer.from('hello world script');

      const res = await request(app)
        .post(`/api/v1/customers/${customerId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'AADHAAR')
        .attach('file', textBuffer, 'malicious.sh');

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('Invalid file type');
    });

    it('rejects files exceeding 5MB limit', async () => {
      // Create a 5.5 MB buffer
      const largeBuffer = Buffer.alloc(5.5 * 1024 * 1024);

      const res = await request(app)
        .post(`/api/v1/customers/${customerId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PAN')
        .attach('file', largeBuffer, 'huge_file.pdf');

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('5 MB');
    });

    it('handles object storage failure gracefully with 500 error without corrupting state', async () => {
      if (storageService.setSimulateFailure) {
        storageService.setSimulateFailure(true);
      }

      const dummyPdf = Buffer.from('%PDF-1.4 test');

      const res = await request(app)
        .post(`/api/v1/customers/${customerId}/documents`)
        .set('Authorization', `Bearer ${staffToken}`)
        .field('documentType', 'PAN')
        .attach('file', dummyPdf, 'pan.pdf');

      expect(res.status).toBe(500);

      // Verify no orphan document was created in DB
      const docs = await CustomerDocument.find({ customerId });
      expect(docs.length).toBe(0);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* IDOR Prevention & Document Access Control                                  */
  /* -------------------------------------------------------------------------- */
  describe('Document Access Control & IDOR Prevention', () => {
    let customerA: InstanceType<typeof Customer>;
    let customerB: InstanceType<typeof Customer>;
    let docA: InstanceType<typeof CustomerDocument>;

    beforeEach(async () => {
      customerA = await Customer.create({
        customerCode: 'CUST-20261101-AAA1',
        fullName: 'Customer Alpha',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876544441',
        address: {
          pincode: '228001',
          city: 'Sultanpur',
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
        },
        kycStatus: 'PENDING',
        createdBy: staffUser._id,
        isArchived: false,
      });

      customerB = await Customer.create({
        customerCode: 'CUST-20261101-BBB2',
        fullName: 'Customer Beta',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876544442',
        address: {
          pincode: '228001',
          city: 'Sultanpur',
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
        },
        kycStatus: 'PENDING',
        createdBy: staffUser._id,
        isArchived: false,
      });

      docA = await CustomerDocument.create({
        customerId: customerA._id,
        documentType: 'AADHAAR',
        originalFileName: 'alpha_aadhaar.pdf',
        storageKey: `customers/${customerA._id}/alpha_aadhaar.pdf`,
        mimeType: 'application/pdf',
        fileSize: 1024,
        checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        documentStatus: 'UPLOADED',
        uploadedBy: staffUser._id,
      });
    });

    it('generates short-lived presigned download URL for customer own document', async () => {
      const res = await request(app)
        .get(`/api/v1/customers/${customerA._id}/documents/${docA._id}/download`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.downloadUrl).toBeDefined();
      expect(res.body.data.expiresInSeconds).toBe(900);
    });

    it('strictly prevents IDOR: requesting Customer A document under Customer B route returns 404', async () => {
      const res = await request(app)
        .get(`/api/v1/customers/${customerB._id}/documents/${docA._id}/download`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(404);
      expect(res.body.error.message).toContain('not found for this customer');
    });

    it('allows MANAGER to review and approve document', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerA._id}/documents/${docA._id}/status`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          documentStatus: 'APPROVED',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.documentStatus).toBe('APPROVED');
    });

    it('forbids STAFF from reviewing or updating document status', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${customerA._id}/documents/${docA._id}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          documentStatus: 'APPROVED',
        });

      expect(res.status).toBe(403);
    });

    it('forbids STAFF and MANAGER from deleting customer documents (Admin only)', async () => {
      const staffRes = await request(app)
        .delete(`/api/v1/customers/${customerA._id}/documents/${docA._id}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(staffRes.status).toBe(403);

      const managerRes = await request(app)
        .delete(`/api/v1/customers/${customerA._id}/documents/${docA._id}`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(managerRes.status).toBe(403);
    });

    it('allows ADMIN to delete customer document', async () => {
      const res = await request(app)
        .delete(`/api/v1/customers/${customerA._id}/documents/${docA._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);

      const dbDoc = await CustomerDocument.findById(docA._id);
      expect(dbDoc).toBeNull();
    });
  });
});
