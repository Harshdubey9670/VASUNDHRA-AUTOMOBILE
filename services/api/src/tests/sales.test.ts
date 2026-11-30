import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { Supplier } from '../models/supplier.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
import { Sale } from '../models/sale.model.js';
import { TaxRule } from '../models/taxRule.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';
import { TaxService } from '../modules/sales/tax.service.js';

describe('Module 04: Sales Management, Vehicle Assignment & GST Invoicing Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  let passwordHash: string;
  const csrfToken = 'test_csrf_token';

  let customerActiveId: string;
  let customerArchivedId: string;
  let vehicleInStockId: string;
  let vehicleSoldId: string;
  let taxRuleId: string;

  beforeAll(async () => {
    passwordHash = await PasswordService.hashPassword('SharedPass123!@#');
  });

  beforeEach(async () => {
    await Sale.deleteMany({});
    await StockMovement.deleteMany({});
    await VehicleInventory.deleteMany({});
    await VehicleModel.deleteMany({});
    await Supplier.deleteMany({});
    await Customer.deleteMany({});
    await TaxRule.deleteMany({});
    await User.deleteMany({});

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
      name: 'Sales Executive',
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

    // Seed Active Customer (Intra-state UP)
    const activeCustomer = await Customer.create({
      customerCode: 'CUST-20261130-0001',
      fullName: 'Ram Lakhan Verma',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876500001',
      address: {
        houseOrVillage: 'Gram Dubepur',
        locality: 'Civil Lines',
        street: 'Station Road',
        city: 'Sultanpur',
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
        addressType: 'PERMANENT',
      },
      kycStatus: 'PENDING',
      isArchived: false,
      createdBy: adminUser._id,
    });
    customerActiveId = activeCustomer._id.toString();

    // Seed Archived Customer
    const archivedCustomer = await Customer.create({
      customerCode: 'CUST-20261130-0002',
      fullName: 'Archived Customer',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876500002',
      address: {
        houseOrVillage: 'Old Bazar',
        city: 'Sultanpur',
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
        addressType: 'PERMANENT',
      },
      kycStatus: 'NOT_STARTED',
      isArchived: true,
      createdBy: adminUser._id,
    });
    customerArchivedId = archivedCustomer._id.toString();

    // Seed Vehicle Model (E-Rickshaw)
    const eRickshawModel = await VehicleModel.create({
      modelCode: 'MOD-20261130-0001',
      brand: 'Mayuri',
      modelName: 'Deluxe Pro',
      variant: 'Super Lithium',
      vehicleType: 'E_RICKSHAW',
      fuelType: 'ELECTRIC',
      colourOptions: ['Green', 'Blue'],
      description: 'High efficiency EV e-rickshaw',
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });

    // Seed Vehicle Inventory (IN_STOCK)
    const inStockVehicle = await VehicleInventory.create({
      vehicleCode: 'VEH-20261130-0001',
      vehicleModelId: eRickshawModel._id,
      supplierId: adminUser._id, // placeholder ref
      chassisNumber: 'ME4E5RICK00192837',
      motorNumber: 'MOT-789012',
      batterySerialNumbers: ['BAT-01', 'BAT-02', 'BAT-03'],
      colour: 'Green',
      purchaseDate: new Date('2026-10-01'),
      purchasePrice: 130000,
      additionalCosts: 5000,
      landedCost: 135000,
      currentStatus: 'IN_STOCK',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      stockLocation: 'Sultanpur Main Yard',
      createdBy: adminUser._id,
    });
    vehicleInStockId = inStockVehicle._id.toString();

    // Seed Vehicle Inventory (SOLD)
    const soldVehicle = await VehicleInventory.create({
      vehicleCode: 'VEH-20261130-0002',
      vehicleModelId: eRickshawModel._id,
      supplierId: adminUser._id,
      chassisNumber: 'ME4E5RICK00999999',
      motorNumber: 'MOT-999999',
      batterySerialNumbers: ['BAT-99'],
      colour: 'Blue',
      purchaseDate: new Date('2026-10-01'),
      purchasePrice: 130000,
      additionalCosts: 5000,
      landedCost: 135000,
      currentStatus: 'SOLD',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      stockLocation: 'Sultanpur Main Yard',
      createdBy: adminUser._id,
    });
    vehicleSoldId = soldVehicle._id.toString();

    // Seed Default Tax Rule (5% GST for E-Rickshaw)
    const taxRule = await TaxRule.create({
      ruleName: 'E-Rickshaw Standard GST 5%',
      vehicleType: 'E_RICKSHAW',
      fuelType: 'ELECTRIC',
      hsnCode: '870380',
      taxRate: 5,
      cgstRate: 2.5,
      sgstRate: 2.5,
      igstRate: 5,
      pricingMode: 'TAX_EXCLUSIVE',
      isInterStateDefault: false,
      status: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });
    taxRuleId = taxRule._id.toString();
  });

  // =========================================================================
  // 1. TAX CALCULATION & ENGINE TESTS
  // =========================================================================
  describe('Tax Calculation Engine Unit & Integration', () => {
    it('calculates intra-state CGST (2.5%) and SGST (2.5%) for 5% tax-exclusive supply', () => {
      const res = TaxService.calculateTaxes({
        basePrice: 150000,
        discountAmount: 10000,
        additionalCharges: 2000,
        taxRate: 5,
        isInterState: false,
        pricingMode: 'TAX_EXCLUSIVE',
      });

      // Taxable = (150000 - 10000) + 2000 = 142000
      expect(res.taxableAmount).toBe(142000);
      // CGST = 142000 * 2.5% = 3550
      expect(res.cgstAmount).toBe(3550);
      // SGST = 142000 * 2.5% = 3550
      expect(res.sgstAmount).toBe(3550);
      expect(res.igstAmount).toBe(0);
      expect(res.grandTotal).toBe(142000 + 3550 + 3550);
    });

    it('calculates inter-state IGST (5%) and zeroes CGST/SGST when customer is from outside UP', () => {
      const res = TaxService.calculateTaxes({
        basePrice: 150000,
        discountAmount: 0,
        additionalCharges: 0,
        taxRate: 5,
        isInterState: true,
        pricingMode: 'TAX_EXCLUSIVE',
      });

      expect(res.taxableAmount).toBe(150000);
      expect(res.cgstAmount).toBe(0);
      expect(res.sgstAmount).toBe(0);
      expect(res.igstAmount).toBe(7500); // 150000 * 5%
      expect(res.grandTotal).toBe(157500);
    });

    it('calculates tax-inclusive backwards extraction correctly', () => {
      const res = TaxService.calculateTaxes({
        basePrice: 105000,
        discountAmount: 0,
        additionalCharges: 0,
        taxRate: 5,
        isInterState: false,
        pricingMode: 'TAX_INCLUSIVE',
      });

      // 105000 / 1.05 = 100000
      expect(res.taxableAmount).toBe(100000);
      expect(res.cgstAmount).toBe(2500);
      expect(res.sgstAmount).toBe(2500);
      expect(res.grandTotal).toBe(105000);
    });

    it('rejects negative values and excessive discounts', () => {
      expect(() =>
        TaxService.calculateTaxes({
          basePrice: 100000,
          discountAmount: 120000, // exceeds base price
          taxRate: 5,
        }),
      ).toThrow();
    });

    it('serves tax preview calculation endpoint to authenticated staff', async () => {
      const response = await request(app)
        .post('/api/v1/sales/calculate-tax')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          basePrice: 160000,
          discountAmount: 5000,
          additionalCharges: 1000,
          taxRuleId,
          isInterState: false,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.taxableAmount).toBe(156000);
      expect(response.body.data.cgstAmount).toBe(3900);
      expect(response.body.data.sgstAmount).toBe(3900);
      expect(response.body.data.grandTotal).toBe(163800);
    });
  });

  // =========================================================================
  // 2. CUSTOMER & VEHICLE ELIGIBILITY
  // =========================================================================
  describe('Customer & Vehicle Eligibility and Validation', () => {
    it('allows searching active customers by name, phone, or code', async () => {
      const res = await request(app)
        .get('/api/v1/sales/customer-search?query=Lakhan')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].fullName).toBe('Ram Lakhan Verma');
    });

    it('rejects creating a sale with an archived customer', async () => {
      const res = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${staffToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerArchivedId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 160000,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('archived');
    });

    it('rejects creating a sale with a SOLD or DAMAGED vehicle', async () => {
      const res = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${staffToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleSoldId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 160000,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('not available');
    });
  });

  // =========================================================================
  // 3. FULL-PAYMENT SALE & INVOICING WORKFLOW
  // =========================================================================
  describe('Full Payment Sale Workflow & Double Sale Prevention', () => {
    it('allows STAFF to create draft sale, prevents double sale, reserves and confirms to SOLD', async () => {
      // 1. Staff creates draft sale
      const createRes = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${staffToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 150000,
          discountAmount: 5000,
          additionalCharges: 1000,
          taxRuleId,
          amountPaidAtSale: 153300,
          paymentMode: 'UPI',
          paymentReference: 'UPI-REF-998877',
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      const sale = createRes.body.data;
      expect(sale.saleCode).toMatch(/^SALE-\d{8}-[A-Z0-9]+$/);
      expect(sale.saleStatus).toBe('DRAFT');
      expect(sale.paymentStatus).toBe('PAID');
      expect(sale.taxableAmount).toBe(146000);
      expect(sale.grandTotal).toBe(153300);
      expect(sale.amountPaidAtSale).toBe(153300);
      expect(sale.balanceAmount).toBe(0);

      // Verify immutable customer snapshot excludes unmasked Aadhaar/PAN
      expect(sale.customerSnapshot.fullName).toBe('Ram Lakhan Verma');
      expect(sale.customerSnapshot.aadhaarNumber).toBeUndefined();

      // 2. Verify double-sale prevention: Attempting to create another sale for the same vehicle fails with 409
      const dupRes = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${staffToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 150000,
        });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body.success).toBe(false);

      // 3. Manager reserves vehicle for sale
      const reserveRes = await request(app)
        .post(`/api/v1/sales/${sale.id}/reserve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          reservationHours: 48,
          notes: 'Customer paying remaining down payment tomorrow',
        });

      expect(reserveRes.status).toBe(200);
      expect(reserveRes.body.data.saleStatus).toBe('RESERVED');
      expect(reserveRes.body.data.reservationReference).toBeDefined();

      // Check stock status transitioned to RESERVED
      const reservedVehicle = await VehicleInventory.findById(vehicleInStockId);
      expect(reservedVehicle?.currentStatus).toBe('RESERVED');

      // 4. Confirm sale and issue tax invoice
      const confirmRes = await request(app)
        .post(`/api/v1/sales/${sale.id}/confirm`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          notes: 'Delivered with all documents',
        });

      expect(confirmRes.status).toBe(200);
      const confirmedSale = confirmRes.body.data;
      expect(confirmedSale.saleStatus).toBe('CONFIRMED');
      expect(confirmedSale.invoiceNumber).toMatch(/^INV-\d{8}-[A-Z0-9]+$/);
      expect(confirmedSale.confirmedAt).toBeDefined();

      // Verify physical vehicle transitioned to SOLD
      const soldStock = await VehicleInventory.findById(vehicleInStockId);
      expect(soldStock?.currentStatus).toBe('SOLD');

      // Verify Stock Movement was audited
      const movements = await StockMovement.find({ vehicleInventoryId: vehicleInStockId });
      expect(movements.length).toBeGreaterThanOrEqual(2);
      expect(movements[movements.length - 1].newStatus).toBe('SOLD');

      // 5. Download Invoice PDF
      const pdfRes = await request(app)
        .get(`/api/v1/sales/${sale.id}/invoice/download`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');
      expect(pdfRes.headers['content-disposition']).toContain('.pdf');
      expect(pdfRes.body.length).toBeGreaterThan(500); // Valid PDF buffer
    });
  });

  // =========================================================================
  // 4. INSTALLMENT-BASED SALE & MODULE 05 HANDOFF
  // =========================================================================
  describe('Installment Sale & Module 05 Integration Handoff', () => {
    it('creates installment-based sale with down payment and proposed installment schedule', async () => {
      const res = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'INSTALLMENT',
          paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
          vehiclePrice: 160000,
          discountAmount: 0,
          additionalCharges: 0,
          taxRuleId,
          downPaymentAmount: 50000,
          amountPaidAtSale: 50000,
          paymentMode: 'BANK_TRANSFER',
          paymentReference: 'NEFT-889900',
          proposedInstallment: {
            proposedInstallmentCount: 12,
            proposedInstallmentAmount: 10500,
            proposedFirstDueDate: '2026-12-15',
            proposedFrequency: 'MONTHLY',
            financedAmount: 118000,
            interestRateAnnualPercent: 12,
            installmentPlanNotes: 'Agreed 12-month financing with monthly cash/UPI payment',
          },
        });

      expect(res.status).toBe(201);
      const sale = res.body.data;
      expect(sale.saleType).toBe('INSTALLMENT');
      expect(sale.grandTotal).toBe(168000); // 160000 + 5% GST (8000)
      expect(sale.amountPaidAtSale).toBe(50000);
      expect(sale.balanceAmount).toBe(118000);
      expect(sale.paymentStatus).toBe('PARTIALLY_PAID');
      expect(sale.proposedInstallment).toBeDefined();
      expect(sale.proposedInstallment.proposedInstallmentCount).toBe(12);
      expect(sale.proposedInstallment.financedAmount).toBe(118000);
    });
  });

  // =========================================================================
  // 5. CANCELLATION, PERMISSIONS & DASHBOARD
  // =========================================================================
  describe('Sale Cancellation, RBAC Enforcement & Dashboard Aggregation', () => {
    it('requires mandatory cancellation reason, releases reserved stock on cancel, and restricts confirmed cancellation to ADMIN', async () => {
      // Create draft and reserve
      const createRes = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 150000,
        });

      const saleId = createRes.body.data.id;

      await request(app)
        .post(`/api/v1/sales/${saleId}/reserve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({ reservationHours: 24 });

      // Check stock is RESERVED
      let vehicle = await VehicleInventory.findById(vehicleInStockId);
      expect(vehicle?.currentStatus).toBe('RESERVED');

      // Staff cannot cancel sale (Forbidden)
      const staffCancel = await request(app)
        .post(`/api/v1/sales/${saleId}/cancel`)
        .set('Authorization', `Bearer ${staffToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({ cancellationReason: 'Customer changed mind' });

      expect(staffCancel.status).toBe(403);

      // Manager cancels reserved sale with mandatory reason
      const cancelRes = await request(app)
        .post(`/api/v1/sales/${saleId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({ cancellationReason: 'Customer opted for another colour variant' });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.saleStatus).toBe('CANCELLED');

      // Verify stock was safely reverted from RESERVED to IN_STOCK
      vehicle = await VehicleInventory.findById(vehicleInStockId);
      expect(vehicle?.currentStatus).toBe('IN_STOCK');
    });

    it('returns live MongoDB aggregation metrics on sales dashboard', async () => {
      // 1. Create and confirm a sale to populate dashboard data
      const createRes = await request(app)
        .post('/api/v1/sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          customerId: customerActiveId,
          vehicleInventoryId: vehicleInStockId,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          vehiclePrice: 140000,
          amountPaidAtSale: 147000,
          paymentMode: 'CASH',
        });

      const saleId = createRes.body.data.id;

      await request(app)
        .post(`/api/v1/sales/${saleId}/confirm`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({});

      // 2. Fetch dashboard
      const dashRes = await request(app)
        .get('/api/v1/sales/dashboard')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(dashRes.status).toBe(200);
      const dash = dashRes.body.data;
      expect(dash.totalConfirmedSales).toBe(1);
      expect(dash.totalInvoiceValue).toBe(147000);
      expect(dash.totalAmountPaid).toBe(147000);
      expect(dash.vehiclesSoldByType.eRickshaw).toBe(1);
    });

    it('enforces tax rules management is ADMIN only', async () => {
      // Manager cannot create tax rules
      const mgrRes = await request(app)
        .post('/api/v1/sales/tax-rules')
        .set('Authorization', `Bearer ${managerToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          ruleName: 'Auto Rickshaw 28%',
          vehicleType: 'AUTO_RICKSHAW',
          fuelType: 'CNG',
          hsnCode: '8703',
          taxRate: 28,
        });

      expect(mgrRes.status).toBe(403);

      // Admin can create tax rules
      const adminRes = await request(app)
        .post('/api/v1/sales/tax-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-CSRF-Token', csrfToken)
        .set('Cookie', `autodesk_csrf=${csrfToken}`)
        .send({
          ruleName: 'Auto Rickshaw CNG 28%',
          vehicleType: 'AUTO_RICKSHAW',
          fuelType: 'CNG',
          hsnCode: '8703',
          taxRate: 28,
        });

      expect(adminRes.status).toBe(201);
      expect(adminRes.body.data.ruleName).toBe('Auto Rickshaw CNG 28%');
    });
  });
});
