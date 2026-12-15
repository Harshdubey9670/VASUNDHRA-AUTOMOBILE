import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer, type ICustomer } from '../models/customer.model.js';
import { VehicleModel, type IVehicleModel } from '../models/vehicleModel.model.js';
import { VehicleInventory, type IVehicleInventory } from '../models/vehicleInventory.model.js';
import { Sale, type ISale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { issueTestAccessToken } from './helpers/issueTestToken.js';
import { PasswordService } from '../services/password.service.js';
import { InstallmentService } from '../modules/finance/installment.service.js';
import { InstallmentSchedulerService } from '../modules/finance/installmentScheduler.service.js';

const app = createApp();

describe('Module 05: Financing, Installments & Payment Receipts Integration Tests', () => {
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  let adminId: string;
  let managerId: string;
  let staffId: string;

  let testCustomer: ICustomer;
  let testVehicleModel: IVehicleModel;
  let testVehicle: IVehicleInventory;
  let testSale: ISale;

  let cachedPasswordHash: string;

  beforeAll(async () => {
    cachedPasswordHash = await PasswordService.hashPassword('Pass@123456');
  });

  beforeEach(async () => {
    await Payment.deleteMany({});
    await Installment.deleteMany({});
    await InstallmentPlan.deleteMany({});
    await Sale.deleteMany({});
    await VehicleInventory.deleteMany({});
    await VehicleModel.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});

    // Create Admin User
    const adminUser = await User.create({
      name: 'Dealership Owner',
      email: 'owner@autodesk-sultanpur.in',
      phone: '9876543210',
      passwordHash: cachedPasswordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });
    adminId = adminUser._id.toString();
    adminToken = await issueTestAccessToken({
      userId: adminId,
      role: 'ADMIN',
      tokenFamilyId: 'finance-admin',
      branch: 'Sultanpur Central',
    });

    // Create Manager User
    const managerUser = await User.create({
      name: 'Branch Manager',
      email: 'manager@autodesk-sultanpur.in',
      phone: '9876543211',
      passwordHash: cachedPasswordHash,
      role: 'MANAGER',
      status: 'ACTIVE',
    });
    managerId = managerUser._id.toString();
    managerToken = await issueTestAccessToken({
      userId: managerId,
      role: 'MANAGER',
      tokenFamilyId: 'finance-manager',
      branch: 'Sultanpur Central',
    });

    // Create Staff User
    const staffUser = await User.create({
      name: 'Sales Executive',
      email: 'staff@autodesk-sultanpur.in',
      phone: '9876543212',
      passwordHash: cachedPasswordHash,
      role: 'STAFF',
      status: 'ACTIVE',
    });
    staffId = staffUser._id.toString();
    staffToken = await issueTestAccessToken({
      userId: staffId,
      role: 'STAFF',
      tokenFamilyId: 'finance-staff',
      branch: 'Sultanpur Central',
    });

    // Create Test Customer
    testCustomer = await Customer.create({
      customerCode: 'CUST-20261130-0001',
      fullName: 'Ramesh Kumar Verma',
      primaryPhone: '9876500001',
      customerType: 'INDIVIDUAL',
      address: {
        houseOrVillage: 'Civil Lines',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      kycStatus: 'VERIFIED',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    // Create Test Vehicle Model
    testVehicleModel = await VehicleModel.create({
      modelCode: 'MOD-20261130-0001',
      brand: 'Yatri',
      modelName: 'Super L5',
      variant: 'Lithium 100Ah',
      vehicleType: 'E_RICKSHAW',
      fuelType: 'ELECTRIC',
      seatingCapacity: 'Driver + 4',
      status: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    // Create In-Stock Physical Vehicle
    testVehicle = await VehicleInventory.create({
      vehicleCode: 'VEH-20261130-0001',
      vehicleModelId: testVehicleModel._id,
      supplierId: adminUser._id,
      chassisNumber: 'MD2A22AY4NC998877',
      motorNumber: 'MTR-EV-48V-9988',
      batterySerialNumbers: ['BAT-A-101', 'BAT-A-102'],
      colour: 'Sky Blue',
      purchaseDate: new Date(),
      purchasePrice: 150000,
      additionalCosts: 5000,
      landedCost: 155000,
      currentStatus: 'SOLD',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      stockLocation: 'Sultanpur Showroom',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    // Create Confirmed Sale for Installment Financing
    testSale = await Sale.create({
      saleCode: 'SALE-20261130-0001',
      invoiceNumber: 'INV-20261130-0001',
      customerId: testCustomer._id,
      vehicleInventoryId: testVehicle._id,
      vehicleModelId: testVehicleModel._id,
      saleType: 'INSTALLMENT',
      saleStatus: 'CONFIRMED',
      invoiceDate: new Date(),
      vehiclePrice: 175000,
      discountAmount: 5000,
      taxableAmount: 170000,
      cgstRate: 2.5,
      cgstAmount: 4250,
      sgstRate: 2.5,
      sgstAmount: 4250,
      igstRate: 0,
      igstAmount: 0,
      additionalCharges: 0,
      roundOff: 0,
      grandTotal: 178500,
      paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
      downPaymentAmount: 38500,
      amountPaidAtSale: 38500,
      balanceAmount: 140000,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'BANK_TRANSFER',
      customerSnapshot: {
        customerId: testCustomer._id.toString(),
        customerCode: testCustomer.customerCode,
        fullName: testCustomer.fullName,
        customerType: testCustomer.customerType,
        phone: testCustomer.primaryPhone,
        addressLine: 'Civil Lines',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        stateCode: '09',
        pincode: '228001',
      },
      vehicleSnapshot: {
        vehicleInventoryId: testVehicle._id.toString(),
        stockCode: testVehicle.vehicleCode,
        vehicleModelId: testVehicleModel._id.toString(),
        brand: testVehicleModel.brand,
        modelName: testVehicleModel.modelName,
        variant: testVehicleModel.variant,
        vehicleType: testVehicleModel.vehicleType,
        fuelType: testVehicleModel.fuelType,
        colour: testVehicle.colour,
        chassisNumber: testVehicle.chassisNumber,
        motorNumber: testVehicle.motorNumber,
        manufacturingYear: 2026,
      },
      dealershipSnapshot: {
        legalName: 'AutoDesk DMS Sultanpur',
        tradeName: 'AutoDesk Sultanpur Dealership',
        address: 'Civil Lines, Sultanpur, Uttar Pradesh',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        stateCode: '09',
        pincode: '228001',
        phone: '9876543210',
        email: 'info@autodesk-sultanpur.in',
        gstin: '09AAACA1234A1Z5',
      },
      taxRuleSnapshot: {
        ruleName: 'E-Rickshaw 5% GST',
        hsnCode: '8703',
        taxRate: 5,
        cgstRate: 2.5,
        sgstRate: 2.5,
        igstRate: 0,
        isInterState: false,
        pricingMode: 'TAX_EXCLUSIVE',
      },
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });
  });

  describe('Installment Engine & Calculation Math', () => {
    it('should correctly calculate zero-interest installment schedules with rounding absorption', () => {
      const principal = 100000;
      const count = 3;
      const { totalInterest, totalPayable, installmentAmounts } =
        InstallmentService.calculateFinancingTerms(principal, 0, 'ZERO_INTEREST', count, 'MONTHLY');

      expect(totalInterest).toBe(0);
      expect(totalPayable).toBe(100000);
      expect(installmentAmounts).toHaveLength(3);
      expect(installmentAmounts[0].total).toBe(33333.33);
      expect(installmentAmounts[1].total).toBe(33333.33);
      // Final installment absorbs 0.01 rounding difference
      expect(installmentAmounts[2].total).toBe(33333.34);
      expect(
        installmentAmounts[0].total + installmentAmounts[1].total + installmentAmounts[2].total,
      ).toBe(100000);
    });

    it('should correctly calculate flat interest financing schedules', () => {
      const principal = 120000;
      const count = 12; // 1 year
      const rate = 10; // 10% annual
      const { totalInterest, totalPayable, installmentAmounts } =
        InstallmentService.calculateFinancingTerms(principal, rate, 'FLAT_RATE', count, 'MONTHLY');

      // Interest = 120,000 * 10% * 1 = 12,000
      expect(totalInterest).toBe(12000);
      expect(totalPayable).toBe(132000);
      expect(installmentAmounts).toHaveLength(12);
      expect(installmentAmounts[0].total).toBe(11000);
    });
  });

  describe('Financing Plan Lifecycle & Schedule Generation', () => {
    it('should allow MANAGER to create a financing plan in DRAFT status', async () => {
      const res = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          interestRateAnnualPercent: 0,
          installmentCount: 12,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
          notes: 'Customer direct financing via Sultanpur dealership',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.planStatus).toBe('DRAFT');
      expect(res.body.data.principalAmount).toBe(140000);
      expect(res.body.data.installmentCount).toBe(12);
      expect(res.body.data.planCode).toMatch(/^PLAN-\d{8}-\d{4}$/);
    });

    it('should reject plan creation when down payment exceeds sale amount', async () => {
      const res = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 200000, // Exceeds 178500!
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 6,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('Financed principal must be positive');
    });

    it('should activate a plan and generate individual installments', async () => {
      // 1. Create plan
      const createRes = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 6,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
        });

      const planId = createRes.body.data.id;

      // 2. Activate plan
      const activateRes = await request(app)
        .patch(`/api/v1/financing/${planId}/activate`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(activateRes.status).toBe(200);
      expect(activateRes.body.success).toBe(true);
      expect(activateRes.body.data.planStatus).toBe('ACTIVE');

      // 3. Verify installments generated in DB
      const installmentsRes = await request(app)
        .get(`/api/v1/financing/${planId}/installments`)
        .set('Authorization', `Bearer ${managerToken}`);

      expect(installmentsRes.status).toBe(200);
      expect(installmentsRes.body.data).toHaveLength(6);
      expect(installmentsRes.body.data[0].installmentNumber).toBe(1);
      expect(installmentsRes.body.data[0].installmentStatus).toBe('UPCOMING');
    });

    it('should allow ADMIN to waive an installment and adjust outstanding balance', async () => {
      const createRes = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 4,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
        });
      const planId = createRes.body.data.id;
      await request(app)
        .patch(`/api/v1/financing/${planId}/activate`)
        .set('Authorization', `Bearer ${managerToken}`);

      const installmentsRes = await request(app)
        .get(`/api/v1/financing/${planId}/installments`)
        .set('Authorization', `Bearer ${managerToken}`);

      const firstInstallment = installmentsRes.body.data[0];

      // Waive first installment
      const waiveRes = await request(app)
        .patch(`/api/v1/installments/${firstInstallment.id}/waive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          waiverReason: 'Special promotional waiver approved by dealership owner',
        });

      expect(waiveRes.status).toBe(200);
      expect(waiveRes.body.data.installmentStatus).toBe('WAIVED');
      expect(waiveRes.body.data.remainingAmount).toBe(0);

      // Verify plan outstanding balance reduced
      const planRes = await request(app)
        .get(`/api/v1/financing/${planId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(planRes.body.data.outstandingAmount).toBe(105000); // 140000 - 35000
    });
  });

  describe('Payment Collection, Allocations & Receipts', () => {
    let activePlanId: string;

    beforeEach(async () => {
      const createRes = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 4, // 140,000 / 4 = 35,000 each
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
        });
      activePlanId = createRes.body.data.id;
      await request(app)
        .patch(`/api/v1/financing/${activePlanId}/activate`)
        .set('Authorization', `Bearer ${managerToken}`);
    });

    it('should collect payment, allocate to earliest installments, and issue receipt', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          installmentPlanId: activePlanId,
          paymentAmount: 40000, // Covers installment #1 (35,000) + 5,000 into installment #2
          paymentMethod: 'UPI',
          transactionReference: 'UPI-REF-20261130-9988',
          paymentPurpose: 'INSTALLMENT',
          notes: 'Customer paid via UPI QR at showroom',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.paymentCode).toMatch(/^PAY-\d{8}-\d{4}$/);
      expect(res.body.data.receiptNumber).toMatch(/^RCPT-\d{8}-\d{4}$/);
      expect(res.body.data.paymentAmount).toBe(40000);
      expect(res.body.data.allocatedAmount).toBe(40000);

      // Check installments status
      const installmentsRes = await request(app)
        .get(`/api/v1/financing/${activePlanId}/installments`)
        .set('Authorization', `Bearer ${staffToken}`);

      const installments = installmentsRes.body.data;
      expect(installments[0].installmentStatus).toBe('PAID');
      expect(installments[0].remainingAmount).toBe(0);

      expect(installments[1].installmentStatus).toBe('PARTIALLY_PAID');
      expect(installments[1].amountPaid).toBe(5000);
      expect(installments[1].remainingAmount).toBe(30000);
    });

    it('should protect against duplicate requests using idempotency key', async () => {
      const idempotencyKey = 'IDEM-KEY-UNIQUE-776655';

      const firstCall = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 10000,
          paymentMethod: 'CASH',
          idempotencyKey,
        });

      expect(firstCall.status).toBe(201);

      // Re-send with identical key
      const secondCall = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 10000,
          paymentMethod: 'CASH',
          idempotencyKey,
        });

      expect(secondCall.status).toBe(201); // Idempotent success returning existing record
      expect(secondCall.body.data.id).toBe(firstCall.body.data.id);
      expect(secondCall.body.data.receiptNumber).toBe(firstCall.body.data.receiptNumber);
    });

    it('should reject payment exceeding total outstanding balance', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 200000, // Exceeds outstanding balance 140000
          paymentMethod: 'CASH',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('exceeds total outstanding balance');
    });

    it('should download A4 payment receipt PDF', async () => {
      const payRes = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 35000,
          paymentMethod: 'CASH',
          paymentPurpose: 'INSTALLMENT',
        });

      const paymentId = payRes.body.data.id;

      const pdfRes = await request(app)
        .get(`/api/v1/payments/${paymentId}/receipt/download`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');
      expect(pdfRes.headers['content-disposition']).toContain('.pdf');
      expect(pdfRes.body.length).toBeGreaterThan(100);
    });

    it('should allow ADMIN to reverse a payment and restore balances', async () => {
      const payRes = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 35000,
          paymentMethod: 'CASH',
          paymentPurpose: 'INSTALLMENT',
        });

      const paymentId = payRes.body.data.id;

      // Reverse payment
      const reverseRes = await request(app)
        .post(`/api/v1/payments/${paymentId}/reverse`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reversalReason: 'Cash receipt entered under wrong customer file by staff',
        });

      expect(reverseRes.status).toBe(200);
      expect(reverseRes.body.data.paymentStatus).toBe('REVERSED');
      expect(reverseRes.body.data.reversalReason).toBe(
        'Cash receipt entered under wrong customer file by staff',
      );

      // Verify installment restored to UPCOMING and unpaid
      const installmentsRes = await request(app)
        .get(`/api/v1/financing/${activePlanId}/installments`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(installmentsRes.body.data[0].amountPaid).toBe(0);
      expect(installmentsRes.body.data[0].remainingAmount).toBe(35000);
    });
  });

  describe('Overdue Scheduler & Financial Dashboard Reports', () => {
    it('should mark past due installments as OVERDUE and update plan status', async () => {
      const createRes = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 2,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-10-01', // Date in the past!
        });
      const planId = createRes.body.data.id;
      await request(app)
        .patch(`/api/v1/financing/${planId}/activate`)
        .set('Authorization', `Bearer ${managerToken}`);

      // Run scheduler job
      const result = await InstallmentSchedulerService.checkAndMarkOverdueInstallments();
      expect(result.overdueInstallmentsCount).toBeGreaterThan(0);

      const plan = await InstallmentPlan.findById(planId);
      expect(plan?.planStatus).toBe('OVERDUE');
    });

    it('should aggregate financial dashboard metrics with real MongoDB data', async () => {
      // Record a payment
      await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 20000,
          paymentMethod: 'UPI',
          transactionReference: 'UPI-DASH-1234',
          paymentPurpose: 'INSTALLMENT',
        });

      const res = await request(app)
        .get('/api/v1/finance/dashboard')
        .set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.collectionsByMethod.upi).toBe(20000);
      expect(res.body.data.totalCollectionsToday).toBe(20000);
    });
  });

  describe('RBAC Permission Matrix for Module 05', () => {
    it('should forbid STAFF from activating or restructuring plans', async () => {
      const createRes = await request(app)
        .post('/api/v1/financing')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          saleId: testSale._id.toString(),
          downPaymentAmount: 38500,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 6,
          installmentFrequency: 'MONTHLY',
          firstDueDate: '2026-12-15',
        });
      const planId = createRes.body.data.id;

      const activateRes = await request(app)
        .patch(`/api/v1/financing/${planId}/activate`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(activateRes.status).toBe(403);

      const restructureRes = await request(app)
        .post(`/api/v1/financing/${planId}/restructure`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          newInstallmentCount: 12,
          restructureReason: 'Staff attempt to restructure',
        });

      expect(restructureRes.status).toBe(403);
    });

    it('should forbid MANAGER from reversing payments (Admin only)', async () => {
      const payRes = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          saleId: testSale._id.toString(),
          paymentAmount: 15000,
          paymentMethod: 'CASH',
        });
      const paymentId = payRes.body.data.id;

      const reverseRes = await request(app)
        .post(`/api/v1/payments/${paymentId}/reverse`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          reversalReason: 'Manager attempt to reverse',
        });

      expect(reverseRes.status).toBe(403);
    });
  });
});
