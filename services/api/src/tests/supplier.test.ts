import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Supplier } from '../models/supplier.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { PurchaseEntry } from '../models/purchaseEntry.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';

describe('Module 03: Supplier Management Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  const csrfToken = 'test_csrf_token';

  beforeEach(async () => {
    await VehicleInventory.deleteMany({});
    await PurchaseEntry.deleteMany({});
    await VehicleModel.deleteMany({});
    await Supplier.deleteMany({});
    await User.deleteMany({});

    const passwordHash = await PasswordService.hashPassword('SharedPass123!@#');

    adminUser = await User.create({
      name: 'Dealership Owner',
      email: 'owner@autodesk.in',
      phone: '9876543210',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    managerUser = await User.create({
      name: 'Store Manager',
      email: 'manager@autodesk.in',
      phone: '9876543211',
      passwordHash,
      role: 'MANAGER',
      status: 'ACTIVE',
    });

    staffUser = await User.create({
      name: 'Floor Staff',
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

  const authHeaders = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'x-csrf-token': csrfToken,
    Cookie: `autodesk_csrf=${csrfToken}`,
  });

  it('should successfully register a supplier with normalized fields and generated supplierCode', async () => {
    const res = await request(app).post('/api/v1/suppliers').set(authHeaders(adminToken)).send({
      supplierType: 'DISTRIBUTOR',
      companyName: 'Awadh Auto Distributors Ltd',
      contactPerson: 'Vikas Sharma',
      phone: '9876501234',
      email: 'VIKAS@AWADHAUTO.COM',
      city: 'Lucknow',
      state: 'Uttar Pradesh',
      pincode: '226001',
      gstin: '09AAACA1234A1Z5',
      notes: 'Primary Bajaj distributor for Awadh region',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.supplierCode).toMatch(/^SUP-\d{8}-[A-F0-9]{4}$/);
    expect(res.body.data.companyName).toBe('Awadh Auto Distributors Ltd');
    expect(res.body.data.email).toBe('vikas@awadhauto.com'); // normalized lowercase
    expect(res.body.data.gstin).toBe('09AAACA1234A1Z5');
  });

  it('should reject invalid GSTIN format with 422 Bad Request / Validation Error', async () => {
    const res = await request(app).post('/api/v1/suppliers').set(authHeaders(managerToken)).send({
      supplierType: 'MANUFACTURER',
      companyName: 'EV Green Wheels',
      contactPerson: 'Sunil Rao',
      phone: '9876501235',
      pincode: '228001',
      gstin: 'INVALID_GSTIN_123',
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it('should prevent duplicate supplier registration by phone number', async () => {
    await request(app).post('/api/v1/suppliers').set(authHeaders(adminToken)).send({
      supplierType: 'DISTRIBUTOR',
      companyName: 'First Supplier',
      contactPerson: 'Same Person',
      phone: '9876509999',
      pincode: '228001',
    });

    const res = await request(app).post('/api/v1/suppliers').set(authHeaders(adminToken)).send({
      supplierType: 'DEALER',
      companyName: 'Duplicate Supplier',
      contactPerson: 'Another Person',
      phone: '9876509999',
      pincode: '228001',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/already exists/i);
  });

  it('should allow STAFF to list and read suppliers, but forbid creation', async () => {
    // STAFF read
    const listRes = await request(app).get('/api/v1/suppliers').set(authHeaders(staffToken));
    expect(listRes.status).toBe(200);

    // STAFF create should be 403 Forbidden
    const createRes = await request(app)
      .post('/api/v1/suppliers')
      .set(authHeaders(staffToken))
      .send({
        supplierType: 'DISTRIBUTOR',
        companyName: 'Forbidden Supplier',
        contactPerson: 'Test',
        phone: '9876508888',
        pincode: '228001',
      });
    expect(createRes.status).toBe(403);
  });

  it('should prevent hard-deletion of a supplier linked to purchase history', async () => {
    const supplierRes = await request(app)
      .post('/api/v1/suppliers')
      .set(authHeaders(adminToken))
      .send({
        supplierType: 'DISTRIBUTOR',
        companyName: 'Locked Supplier Ltd',
        contactPerson: 'Arun Singh',
        phone: '9876507777',
        pincode: '228001',
      });
    const supplierId = supplierRes.body.data.id;

    // Create a vehicle model
    const modelRes = await request(app)
      .post('/api/v1/inventory/models')
      .set(authHeaders(adminToken))
      .send({
        vehicleType: 'AUTO_RICKSHAW',
        brand: 'Bajaj',
        modelName: 'RE Compact',
        variant: 'CNG 2026',
        fuelType: 'CNG',
        colourOptions: ['Yellow & Black'],
      });
    const modelId = modelRes.body.data.id;

    // Create purchase entry linked to this supplier
    await request(app)
      .post('/api/v1/inventory/purchases')
      .set(authHeaders(adminToken))
      .send({
        supplierId,
        supplierInvoiceNumber: 'INV-TEST-001',
        invoiceDate: '2026-11-30',
        vehicleItems: [
          {
            vehicleModelId: modelId,
            orderedQuantity: 2,
            unitPurchasePrice: 210000,
            colour: 'Yellow & Black',
          },
        ],
      });

    // Attempt deletion
    const deleteRes = await request(app)
      .delete(`/api/v1/suppliers/${supplierId}`)
      .set(authHeaders(adminToken));

    expect(deleteRes.status).toBe(400);
    expect(deleteRes.body.error.message).toMatch(/purchase order/i);

    // Verify supplier still exists
    const getRes = await request(app)
      .get(`/api/v1/suppliers/${supplierId}`)
      .set(authHeaders(adminToken));
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.purchaseCount).toBe(1);
  });
});
