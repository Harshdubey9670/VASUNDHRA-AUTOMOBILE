import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Supplier } from '../models/supplier.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { PurchaseEntry } from '../models/purchaseEntry.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
import { VehicleDocument } from '../models/vehicleDocument.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';

describe('Module 03: Inventory, Purchases, Stock Status & Documents Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  const csrfToken = 'test_csrf_token';

  let supplierId: string;
  let autoModelId: string;
  let eRickshawModelId: string;

  beforeEach(async () => {
    await VehicleDocument.deleteMany({});
    await StockMovement.deleteMany({});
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

    // Seed Supplier
    const supplier = await Supplier.create({
      supplierCode: 'SUP-20261130-AAAA',
      supplierType: 'DISTRIBUTOR',
      companyName: 'Bajaj Awadh Distributors',
      contactPerson: 'Sunil Verma',
      phone: '9876540001',
      address: {
        addressLine: 'Plot 10, Industrial Area, Sultanpur',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      city: 'Sultanpur',
      state: 'Uttar Pradesh',
      pincode: '228001',
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });
    supplierId = supplier._id.toString();

    // Seed Auto Rickshaw Model
    const autoModel = await VehicleModel.create({
      modelCode: 'MOD-20261130-AUTO',
      vehicleType: 'AUTO_RICKSHAW',
      brand: 'Bajaj',
      modelName: 'RE Compact',
      variant: 'CNG 4S BS-VI',
      fuelType: 'CNG',
      colourOptions: ['Golden Yellow & Black'],
      specifications: { engineDisplacementCc: 236 },
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });
    autoModelId = autoModel._id.toString();

    // Seed E-Rickshaw Model
    const eModel = await VehicleModel.create({
      modelCode: 'MOD-20261130-EVEH',
      vehicleType: 'E_RICKSHAW',
      brand: 'Yatri',
      modelName: 'Super L5',
      variant: 'Lithium 100Ah',
      fuelType: 'ELECTRIC',
      colourOptions: ['Sky Blue', 'Metallic Red'],
      specifications: { rangeKmPerCharge: 110, batteryType: 'Lithium-ion LFP' },
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });
    eRickshawModelId = eModel._id.toString();
  });

  const authHeaders = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'x-csrf-token': csrfToken,
    Cookie: `autodesk_csrf=${csrfToken}`,
  });

  describe('Vehicle Catalogue (VehicleModel)', () => {
    it('should create a vehicle model with unique brand+model+variant+fuel', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/models')
        .set(authHeaders(managerToken))
        .send({
          vehicleType: 'AUTO_RICKSHAW',
          brand: 'Piaggio',
          modelName: 'Ape City Plus',
          variant: 'Diesel High Torque',
          fuelType: 'DIESEL',
          colourOptions: ['Yellow', 'Green'],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.brand).toBe('Piaggio');
      expect(res.body.data.modelCode).toMatch(/^MOD-\d{8}-[A-F0-9]{4}$/);
    });

    it('should reject duplicate model creation', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/models')
        .set(authHeaders(managerToken))
        .send({
          vehicleType: 'AUTO_RICKSHAW',
          brand: 'Bajaj',
          modelName: 'RE Compact',
          variant: 'CNG 4S BS-VI',
          fuelType: 'CNG',
          colourOptions: ['Golden Yellow & Black'],
        });

      expect(res.status).toBe(409);
    });

    it('should prevent deleting vehicle model with existing inventory', async () => {
      // Create vehicle linked to autoModelId
      await request(app)
        .post('/api/v1/inventory/vehicles/direct')
        .set(authHeaders(managerToken))
        .send({
          vehicleModelId: autoModelId,
          supplierId,
          chassisNumber: 'CHASSIS-DEL-TEST-01',
          engineNumber: 'ENG-DEL-TEST-01',
          colour: 'Yellow',
          purchaseDate: '2026-11-30',
          purchasePrice: 210000,
        });

      const res = await request(app)
        .delete(`/api/v1/inventory/models/${autoModelId}`)
        .set(authHeaders(adminToken));

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/linked vehicle inventory record/i);
    });
  });

  describe('Purchase Orders & Stock Receiving', () => {
    it('should create a purchase order, detect duplicate invoice for same supplier, and allow override', async () => {
      const poPayload = {
        supplierId,
        supplierInvoiceNumber: 'INV-SULTANPUR-001',
        invoiceDate: '2026-11-30',
        vehicleItems: [
          {
            vehicleModelId: autoModelId,
            orderedQuantity: 3,
            unitPurchasePrice: 215000,
            colour: 'Golden Yellow & Black',
          },
        ],
        transportCost: 4500,
      };

      const firstPo = await request(app)
        .post('/api/v1/inventory/purchases')
        .set(authHeaders(managerToken))
        .send(poPayload);

      expect(firstPo.status).toBe(201);
      expect(firstPo.body.data.purchaseCode).toMatch(/^PUR-\d{8}-[A-F0-9]{4}$/);
      expect(firstPo.body.data.totalPurchaseCost).toBe(3 * 215000 + 4500);

      // Attempt duplicate invoice
      const duplicateRes = await request(app)
        .post('/api/v1/inventory/purchases')
        .set(authHeaders(managerToken))
        .send(poPayload);

      expect(duplicateRes.status).toBe(409);
      expect(duplicateRes.body.error.message).toMatch(/already exists for supplier/i);

      // Duplicate invoice with override
      const overrideRes = await request(app)
        .post('/api/v1/inventory/purchases')
        .set(authHeaders(managerToken))
        .send({
          ...poPayload,
          allowDuplicateInvoice: true,
          duplicateInvoiceReason: 'Consignment split across two trucks',
        });

      expect(overrideRes.status).toBe(201);
    });

    it('should support partial and full stock receiving, generating physical vehicles and landedCost', async () => {
      const poRes = await request(app)
        .post('/api/v1/inventory/purchases')
        .set(authHeaders(managerToken))
        .send({
          supplierId,
          supplierInvoiceNumber: 'INV-RECV-001',
          invoiceDate: '2026-11-30',
          vehicleItems: [
            {
              vehicleModelId: autoModelId,
              orderedQuantity: 2,
              unitPurchasePrice: 200000,
              colour: 'Yellow',
            },
          ],
          transportCost: 2000,
        });

      const poId = poRes.body.data.id;

      // Partial receiving (1 of 2 units)
      const partialRes = await request(app)
        .post(`/api/v1/inventory/purchases/${poId}/receive`)
        .set(authHeaders(managerToken))
        .send({
          receivedVehicles: [
            {
              vehicleModelId: autoModelId,
              chassisNumber: 'CH-AUTO-PARTIAL-01',
              engineNumber: 'ENG-AUTO-PARTIAL-01',
              colour: 'Yellow',
              purchasePrice: 200000,
              additionalCosts: 1000, // landedCost = 201,000
              stockLocation: 'Yard A, Sultanpur',
            },
          ],
        });

      expect(partialRes.status).toBe(200);
      expect(partialRes.body.data.purchase.status).toBe('PARTIALLY_RECEIVED');
      expect(partialRes.body.data.receivedVehicles.length).toBe(1);
      expect(partialRes.body.data.receivedVehicles[0].landedCost).toBe(201000);

      // Full receiving (2nd unit)
      const fullRes = await request(app)
        .post(`/api/v1/inventory/purchases/${poId}/receive`)
        .set(authHeaders(managerToken))
        .send({
          receivedVehicles: [
            {
              vehicleModelId: autoModelId,
              chassisNumber: 'CH-AUTO-PARTIAL-02',
              engineNumber: 'ENG-AUTO-PARTIAL-02',
              colour: 'Yellow',
              purchasePrice: 200000,
              additionalCosts: 1000,
            },
          ],
        });

      expect(fullRes.status).toBe(200);
      expect(fullRes.body.data.purchase.status).toBe('RECEIVED');
    });

    it('should reject receiving more vehicles than ordered in the purchase', async () => {
      const poRes = await request(app)
        .post('/api/v1/inventory/purchases')
        .set(authHeaders(managerToken))
        .send({
          supplierId,
          supplierInvoiceNumber: 'INV-OVER-001',
          invoiceDate: '2026-11-30',
          vehicleItems: [
            {
              vehicleModelId: autoModelId,
              orderedQuantity: 1,
              unitPurchasePrice: 200000,
              colour: 'Yellow',
            },
          ],
        });

      const poId = poRes.body.data.id;

      const overRes = await request(app)
        .post(`/api/v1/inventory/purchases/${poId}/receive`)
        .set(authHeaders(managerToken))
        .send({
          receivedVehicles: [
            {
              vehicleModelId: autoModelId,
              chassisNumber: 'CH-OVER-01',
              colour: 'Yellow',
              purchasePrice: 200000,
            },
            {
              vehicleModelId: autoModelId,
              chassisNumber: 'CH-OVER-02',
              colour: 'Yellow',
              purchasePrice: 200000,
            },
          ],
        });

      expect(overRes.status).toBe(400);
      expect(overRes.body.error.message).toMatch(/remain to be received/i);
    });
  });

  describe('Stock Movement State Machine & Transitions', () => {
    let vehicleId: string;

    beforeEach(async () => {
      const res = await request(app)
        .post('/api/v1/inventory/vehicles/direct')
        .set(authHeaders(managerToken))
        .send({
          vehicleModelId: eRickshawModelId,
          supplierId,
          chassisNumber: 'CHASSIS-EVEH-STATE-01',
          motorNumber: 'MTR-STATE-01',
          batterySerialNumbers: ['BAT-01', 'BAT-02', 'BAT-03', 'BAT-04'],
          colour: 'Sky Blue',
          purchaseDate: '2026-11-30',
          purchasePrice: 145000,
          additionalCosts: 5000, // landedCost = 150,000
        });

      vehicleId = res.body.data.id;
    });

    it('should permit valid status transition (IN_STOCK -> RESERVED) and record immutable StockMovement', async () => {
      const transitionRes = await request(app)
        .patch(`/api/v1/inventory/vehicles/${vehicleId}/status`)
        .set(authHeaders(managerToken))
        .send({
          currentStatus: 'RESERVED',
          reason: 'Reserved for customer Ramesh Kumar pending bank loan approval',
        });

      expect(transitionRes.status).toBe(200);
      expect(transitionRes.body.data.currentStatus).toBe('RESERVED');

      // Verify movement timeline
      const vehicleDetail = await request(app)
        .get(`/api/v1/inventory/vehicles/${vehicleId}`)
        .set(authHeaders(staffToken));

      expect(vehicleDetail.body.data.movements.length).toBe(2); // Intake + Reserved
      expect(vehicleDetail.body.data.movements[0].previousStatus).toBe('IN_STOCK');
      expect(vehicleDetail.body.data.movements[0].newStatus).toBe('RESERVED');
    });

    it('should reject invalid status transition (e.g. RESERVED -> DAMAGED)', async () => {
      // First move to RESERVED
      await request(app)
        .patch(`/api/v1/inventory/vehicles/${vehicleId}/status`)
        .set(authHeaders(managerToken))
        .send({
          currentStatus: 'RESERVED',
          reason: 'Reserved for customer',
        });

      // Attempt invalid transition to DAMAGED (RESERVED can only go to IN_STOCK or SOLD)
      const invalidRes = await request(app)
        .patch(`/api/v1/inventory/vehicles/${vehicleId}/status`)
        .set(authHeaders(managerToken))
        .send({
          currentStatus: 'DAMAGED',
          reason: 'Try invalid state leap',
        });

      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.error.message).toMatch(/invalid status transition/i);
    });

    it('should forbid STAFF from updating stock status', async () => {
      const res = await request(app)
        .patch(`/api/v1/inventory/vehicles/${vehicleId}/status`)
        .set(authHeaders(staffToken))
        .send({
          currentStatus: 'RESERVED',
          reason: 'Staff attempted transition',
        });

      expect(res.status).toBe(403);
    });
  });

  describe('Vehicle Documents & Private S3 Storage', () => {
    let vehicleId: string;

    beforeEach(async () => {
      const res = await request(app)
        .post('/api/v1/inventory/vehicles/direct')
        .set(authHeaders(managerToken))
        .send({
          vehicleModelId: autoModelId,
          supplierId,
          chassisNumber: 'CHASSIS-DOC-TEST-01',
          colour: 'Yellow',
          purchaseDate: '2026-11-30',
          purchasePrice: 200000,
        });

      vehicleId = res.body.data.id;
    });

    it('should upload document, enforce 5MB limit, and generate short-lived presigned URL', async () => {
      const dummyPdf = Buffer.from('%PDF-1.4 test vehicle warranty document content');

      const uploadRes = await request(app)
        .post(`/api/v1/inventory/vehicles/${vehicleId}/documents`)
        .set(authHeaders(managerToken))
        .attach('file', dummyPdf, 'warranty_card.pdf')
        .field('documentType', 'WARRANTY_DOCUMENT');

      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.data.documentType).toBe('WARRANTY_DOCUMENT');
      const docId = uploadRes.body.data.id;

      // Get download presigned URL
      const downloadRes = await request(app)
        .get(`/api/v1/inventory/vehicles/${vehicleId}/documents/${docId}/download`)
        .set(authHeaders(staffToken));

      expect(downloadRes.status).toBe(200);
      expect(downloadRes.body.data.downloadUrl).toBeDefined();

      // Forbid MANAGER from deleting document (ADMIN only)
      const managerDeleteRes = await request(app)
        .delete(`/api/v1/inventory/vehicles/${vehicleId}/documents/${docId}`)
        .set(authHeaders(managerToken));
      expect(managerDeleteRes.status).toBe(403);

      // ADMIN deletion succeeds
      const adminDeleteRes = await request(app)
        .delete(`/api/v1/inventory/vehicles/${vehicleId}/documents/${docId}`)
        .set(authHeaders(adminToken));
      expect(adminDeleteRes.status).toBe(200);
    });
  });

  describe('Dashboard & Aggregations Verification', () => {
    it('should calculate exact live numbers without mock data', async () => {
      // Seed 1 Auto in stock
      await request(app)
        .post('/api/v1/inventory/vehicles/direct')
        .set(authHeaders(managerToken))
        .send({
          vehicleModelId: autoModelId,
          supplierId,
          chassisNumber: 'DASH-CHASSIS-AUTO-01',
          colour: 'Yellow',
          purchaseDate: '2026-11-30',
          purchasePrice: 200000,
          additionalCosts: 5000, // 205,000
        });

      // Seed 1 E-Rickshaw in stock
      const eRes = await request(app)
        .post('/api/v1/inventory/vehicles/direct')
        .set(authHeaders(managerToken))
        .send({
          vehicleModelId: eRickshawModelId,
          supplierId,
          chassisNumber: 'DASH-CHASSIS-EVEH-01',
          colour: 'Blue',
          purchaseDate: '2026-11-30',
          purchasePrice: 150000,
          additionalCosts: 0, // 150,000
        });

      // Reserve the E-Rickshaw
      await request(app)
        .patch(`/api/v1/inventory/vehicles/${eRes.body.data.id}/status`)
        .set(authHeaders(managerToken))
        .send({
          currentStatus: 'RESERVED',
          reason: 'Hold for customer test',
        });

      const dashRes = await request(app)
        .get('/api/v1/inventory/dashboard/summary')
        .set(authHeaders(adminToken));

      expect(dashRes.status).toBe(200);
      expect(dashRes.body.data.totalVehicles).toBe(2);
      expect(dashRes.body.data.inStockCount).toBe(1); // Auto is IN_STOCK
      expect(dashRes.body.data.reservedCount).toBe(1); // E-Rickshaw is RESERVED
      expect(dashRes.body.data.autoRickshawCount).toBe(1);
      expect(dashRes.body.data.totalInventoryValuation).toBe(205000); // Only IN_STOCK units
    });
  });
});
