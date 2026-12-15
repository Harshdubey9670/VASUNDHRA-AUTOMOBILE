import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { Sale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { FinancialAudit } from '../models/financialAudit.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';

describe('Module 06D: Financial Audit Trail, Dashboard, Filters & Export Integration Tests', () => {
  const app = createApp();

  let adminUser: InstanceType<typeof User>;
  let managerUser: InstanceType<typeof User>;
  let staffUser: InstanceType<typeof User>;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  let customer: InstanceType<typeof Customer>;
  let sale: InstanceType<typeof Sale>;
  let plan: InstanceType<typeof InstallmentPlan>;
  let installment: InstanceType<typeof Installment>;
  let payment: InstanceType<typeof Payment>;

  beforeEach(async () => {
    await FinancialAudit.deleteMany({});
    await AuditLog.deleteMany({});
    await Payment.deleteMany({});
    await Installment.deleteMany({});
    await InstallmentPlan.deleteMany({});
    await Sale.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});

    const passwordHash = await PasswordService.hashPassword('FinAudit123!@#');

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
      tokenFamilyId: 'finaudit-admin',
      branch: 'Sultanpur Central',
    });

    managerToken = TokenService.generateAccessToken({
      userId: managerUser._id.toString(),
      role: 'MANAGER',
      tokenFamilyId: 'finaudit-manager',
      branch: 'Sultanpur Central',
    });

    staffToken = TokenService.generateAccessToken({
      userId: staffUser._id.toString(),
      role: 'STAFF',
      tokenFamilyId: 'finaudit-staff',
      branch: 'Sultanpur Central',
    });

    customer = await Customer.create({
      customerCode: 'CUST-202607-0001',
      fullName: 'Mahesh Yadav',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876501111',
      address: {
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      kycStatus: 'VERIFIED',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    sale = await Sale.create({
      saleCode: 'SALE-20260701-0001',
      invoiceNumber: 'INV-20260701-0001',
      customerId: customer._id,
      vehicleInventoryId: new mongoose.Types.ObjectId(),
      vehicleModelId: new mongoose.Types.ObjectId(),
      saleType: 'INSTALLMENT',
      saleStatus: 'CONFIRMED',
      invoiceDate: new Date('2026-07-01'),
      vehiclePrice: 200000,
      discountAmount: 0,
      taxableAmount: 190476.19,
      cgstRate: 2.5,
      cgstAmount: 4761.9,
      sgstRate: 2.5,
      sgstAmount: 4761.91,
      igstRate: 0,
      igstAmount: 0,
      isInterState: false,
      additionalCharges: 0,
      roundOff: 0,
      grandTotal: 200000,
      paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
      downPaymentAmount: 50000,
      amountPaidAtSale: 50000,
      balanceAmount: 150000,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'UPI',
      customerSnapshot: {
        customerId: customer._id.toString(),
        customerCode: customer.customerCode,
        fullName: customer.fullName,
        phone: customer.primaryPhone,
        customerType: 'INDIVIDUAL',
        addressLine: 'Civil Lines',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        stateCode: '09',
        pincode: '228001',
      },
      vehicleSnapshot: {
        vehicleInventoryId: new mongoose.Types.ObjectId().toString(),
        stockCode: 'VEH-2026-0001',
        vehicleModelId: new mongoose.Types.ObjectId().toString(),
        vehicleType: 'E_RICKSHAW',
        brand: 'Mahindra',
        modelName: 'Treo',
        variant: 'Yaari',
        fuelType: 'ELECTRIC',
        colour: 'Blue',
        chassisNumber: 'CHFINAUDIT01',
        manufacturingYear: 2026,
      },
      dealershipSnapshot: {
        legalName: 'Vasundhra Auto',
        tradeName: 'AutoDesk Sultanpur',
        address: 'Civil Lines, Sultanpur, UP',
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
        pricingMode: 'TAX_INCLUSIVE',
      },
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    plan = await InstallmentPlan.create({
      planCode: 'PLAN-20260701-0001',
      saleId: sale._id,
      customerId: customer._id,
      principalAmount: 150000,
      interestRateAnnualPercent: 0,
      interestMethod: 'ZERO_INTEREST',
      totalInterestAmount: 0,
      totalPayableAmount: 150000,
      downPaymentAmount: 50000,
      installmentCount: 12,
      installmentFrequency: 'MONTHLY',
      firstDueDate: new Date('2026-08-01'),
      lastDueDate: new Date('2027-07-01'),
      amountCollected: 12500,
      outstandingAmount: 137500,
      planStatus: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    installment = await Installment.create({
      installmentPlanId: plan._id,
      saleId: sale._id,
      customerId: customer._id,
      installmentNumber: 1,
      dueDate: new Date('2026-08-01'),
      principalDue: 12500,
      interestDue: 0,
      totalDue: 12500,
      amountPaid: 12500,
      remainingAmount: 0,
      installmentStatus: 'PAID',
    });

    payment = await Payment.create({
      paymentCode: 'PAY-20260701-0001',
      receiptNumber: 'RCPT-20260701-0001',
      saleId: sale._id,
      installmentPlanId: plan._id,
      customerId: customer._id,
      paymentAmount: 12500,
      paymentDate: new Date('2026-07-05'),
      paymentMethod: 'UPI',
      transactionReference: 'UTR123456',
      paymentStatus: 'COMPLETED',
      paymentPurpose: 'INSTALLMENT',
      allocatedAmount: 12500,
      unallocatedAmount: 0,
      collectedBy: staffUser._id,
    });
  });

  describe('RBAC, Validation & Empty Dataset Handling', () => {
    it('allows ADMIN only and returns 401/403 for unauthenticated, STAFF, and MANAGER', async () => {
      const created = await FinancialAudit.create({
        action: 'PAYMENT_COLLECT',
        entityType: 'PAYMENT',
        entityId: payment._id.toString(),
        saleId: sale._id,
        customerId: customer._id,
        newValues: { paymentAmount: 12500 },
        performedBy: staffUser._id,
      });

      const endpoints = [
        '/api/v1/audit/financial',
        '/api/v1/audit/financial/dashboard',
        '/api/v1/audit/financial/export',
        `/api/v1/audit/financial/${created._id.toString()}`,
      ];

      for (const ep of endpoints) {
        const unauth = await request(app).get(ep);
        expect(unauth.status).toBe(401);

        const staffRes = await request(app).get(ep).set('Authorization', `Bearer ${staffToken}`);
        expect(staffRes.status).toBe(403);

        const mgrRes = await request(app).get(ep).set('Authorization', `Bearer ${managerToken}`);
        expect(mgrRes.status).toBe(403);

        const adminRes = await request(app).get(ep).set('Authorization', `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
      }
    });

    it('rejects invalid IDs, inverted/oversized date ranges, and handles empty datasets cleanly', async () => {
      const badId = await request(app)
        .get('/api/v1/audit/financial/not-an-id')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badId.status).toBe(422);

      const badRange = await request(app)
        .get('/api/v1/audit/financial?startDate=2026-07-10&endDate=2026-07-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badRange.status).toBe(422);

      const oversizedRange = await request(app)
        .get('/api/v1/audit/financial?startDate=2024-01-01&endDate=2026-07-01')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(oversizedRange.status).toBe(422);

      const excessExport = await request(app)
        .get('/api/v1/audit/financial/export?limit=2500')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(excessExport.status).toBe(422);

      const emptyDash = await request(app)
        .get('/api/v1/audit/financial/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(emptyDash.status).toBe(200);
      expect(emptyDash.body.data.totalEvents).toBe(0);
      expect(emptyDash.body.data.eventsByAction).toEqual([]);
      expect(emptyDash.body.data.recentChanges).toEqual([]);
    });
  });

  describe('Filtering, Hydration, Dashboard Aggregation & Diff Inspector', () => {
    it('supports all filters, date boundaries, pagination, sorting, and live MongoDB aggregation', async () => {
      const day1 = new Date('2026-07-05T14:00:00.000+05:30');
      const day2 = new Date('2026-07-06T16:30:00.000+05:30');

      const entries = await FinancialAudit.create([
        {
          action: 'FINANCING_PLAN_CREATE',
          entityType: 'INSTALLMENT_PLAN',
          entityId: plan._id.toString(),
          saleId: sale._id,
          customerId: customer._id,
          newValues: { planCode: plan.planCode, principalAmount: 150000 },
          performedBy: managerUser._id,
          timestamp: day1,
        },
        {
          action: 'PAYMENT_COLLECT',
          entityType: 'PAYMENT',
          entityId: payment._id.toString(),
          saleId: sale._id,
          customerId: customer._id,
          previousValues: { balanceAmount: 150000 },
          newValues: {
            paymentAmount: 12500,
            receiptNumber: payment.receiptNumber,
            balanceAmount: 137500,
          },
          reason: 'EMI #1 UPI collected',
          performedBy: staffUser._id,
          timestamp: day1,
        },
        {
          action: 'INSTALLMENT_WAIVE',
          entityType: 'INSTALLMENT',
          entityId: installment._id.toString(),
          saleId: sale._id,
          customerId: customer._id,
          previousValues: { remainingAmount: 500, status: 'DUE' },
          newValues: { remainingAmount: 0, status: 'WAIVED' },
          reason: 'Goodwill waiver',
          performedBy: adminUser._id,
          timestamp: day2,
        },
        {
          action: 'PAYMENT_REVERSE',
          entityType: 'PAYMENT',
          entityId: payment._id.toString(),
          saleId: sale._id,
          customerId: customer._id,
          previousValues: { paymentStatus: 'COMPLETED', balanceAmount: 137500 },
          newValues: { paymentStatus: 'REVERSED', balanceAmount: 150000 },
          reason: 'UTR bounced reversal',
          performedBy: adminUser._id,
          timestamp: day2,
        },
        {
          action: 'FINANCING_PLAN_RESTRUCTURE',
          entityType: 'INSTALLMENT_PLAN',
          entityId: plan._id.toString(),
          saleId: sale._id,
          customerId: customer._id,
          previousValues: { installmentCount: 12, nested: { mode: 'OLD' } },
          newValues: { installmentCount: 10, nested: { mode: 'NEW' } },
          reason: 'Customer requested shorter tenure',
          performedBy: adminUser._id,
          timestamp: day2,
        },
      ]);

      // Dashboard aggregation across full range
      const dashRes = await request(app)
        .get('/api/v1/audit/financial/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dashRes.status).toBe(200);
      const d = dashRes.body.data;
      expect(d.totalEvents).toBe(5);
      expect(d.paymentEvents).toBe(2);
      expect(d.paymentReversals).toBe(1);
      expect(d.installmentWaivers).toBe(1);
      expect(d.planRestructures).toBe(1);
      expect(d.planLifecycleEvents).toBe(1);
      expect(d.auditedCollectedAmount).toBe(12500);
      expect(d.auditedReversedAmount).toBe(12500);
      expect(d.auditedWaivedAmount).toBe(500);
      expect(d.eventsByDay.length).toBe(2);

      // Date-filtered dashboard (IST July 5 only -> 2 events)
      const day1Dash = await request(app)
        .get('/api/v1/audit/financial/dashboard?startDate=2026-07-05&endDate=2026-07-05')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(day1Dash.status).toBe(200);
      expect(day1Dash.body.data.totalEvents).toBe(2);

      // Filter by installmentPlanId catches plan + child payment + child installment!
      const byPlan = await request(app)
        .get(`/api/v1/audit/financial?installmentPlanId=${plan._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byPlan.status).toBe(200);
      expect(byPlan.body.data.total).toBe(5);

      // Filter by paymentId, installmentId, saleId, customerId, performedBy, search
      const byPayment = await request(app)
        .get(`/api/v1/audit/financial?paymentId=${payment._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byPayment.body.data.total).toBe(2);

      const byInst = await request(app)
        .get(`/api/v1/audit/financial?installmentId=${installment._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byInst.body.data.total).toBe(1);

      const byUser = await request(app)
        .get(`/api/v1/audit/financial?performedBy=${staffUser._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byUser.body.data.total).toBe(1);

      const searchByReceipt = await request(app)
        .get(`/api/v1/audit/financial?search=${payment.receiptNumber}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(searchByReceipt.body.data.total).toBe(1);

      // Pagination & detail fieldDiffs inspection
      const pageRes = await request(app)
        .get('/api/v1/audit/financial?page=1&limit=2&sortBy=action&sortOrder=asc')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pageRes.body.data.totalPages).toBe(3);
      expect(pageRes.body.data.items.length).toBe(2);

      const detailRes = await request(app)
        .get(`/api/v1/audit/financial/${entries[4]!._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.sale.saleCode).toBe(sale.saleCode);
      expect(detailRes.body.data.customer.fullName).toBe('Mahesh Yadav');
      expect(
        detailRes.body.data.fieldDiffs.some(
          (f: { field: string; changed: boolean }) => f.field === 'installmentCount' && f.changed,
        ),
      ).toBe(true);
    });

    it('gracefully handles missing/deleted actors and missing related entities', async () => {
      const deletedUserId = new mongoose.Types.ObjectId();
      const missingSaleId = new mongoose.Types.ObjectId();
      const missingCustId = new mongoose.Types.ObjectId();

      const orphan = await FinancialAudit.create({
        action: 'FINANCIAL_ADJUSTMENT',
        entityType: 'ADJUSTMENT',
        entityId: new mongoose.Types.ObjectId().toString(),
        saleId: missingSaleId,
        customerId: missingCustId,
        performedBy: deletedUserId,
        newValues: { amount: 100 },
      });

      const res = await request(app)
        .get(`/api/v1/audit/financial/${orphan._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.performedBy.isDeleted).toBe(true);
      expect(res.body.data.performedBy.name).toContain('Deleted');
      expect(res.body.data.sale.saleCode).toBe('Unavailable Sale');
      expect(res.body.data.customer.fullName).toBe('Unavailable Customer');
    });
  });

  describe('Redaction, CSV Export Safety, Immutability & Data Integrity', () => {
    it('redacts sensitive fields, neutralizes CSV formula injection, escapes RFC4180 cells, and preserves payment history', async () => {
      await FinancialAudit.create({
        action: 'PAYMENT_COLLECT',
        entityType: 'PAYMENT',
        entityId: payment._id.toString(),
        saleId: sale._id,
        customerId: customer._id,
        previousValues: { aadhaar: '123456789012', secretToken: 'tok-999' },
        newValues: {
          paymentAmount: 12500,
          pan: 'ABCDE1234F',
          storageKey: 'vault/private.pdf',
          signedUrl: 'https://s3.test/url?X-Amz-Signature=deadbeef',
        },
        reason: '=HYPERLINK("http://evil"), "quoted"\nline2',
        performedBy: staffUser._id,
      });

      const listRes = await request(app)
        .get('/api/v1/audit/financial')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      const serialized = JSON.stringify(listRes.body.data.items[0]);
      expect(serialized).not.toContain('123456789012');
      expect(serialized).not.toContain('ABCDE1234F');
      expect(serialized).not.toContain('tok-999');
      expect(serialized).not.toContain('vault/private.pdf');
      expect(serialized).not.toContain('deadbeef');

      const csvRes = await request(app)
        .get('/api/v1/audit/financial/export')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.headers['content-disposition']).toMatch(
        /attachment; filename="autodesk-financial-audit-.*\.csv"/,
      );
      expect(csvRes.text).toContain(`"'=HYPERLINK(""http://evil""), ""quoted""`);
      expect(csvRes.text).not.toContain('123456789012');

      // Export logged in Security AuditLog (non-recursive) and zero extra rows added to FinancialAudit
      expect(await FinancialAudit.countDocuments()).toBe(1);
      expect(await AuditLog.countDocuments({ action: 'FINANCIAL_AUDIT_EXPORT' })).toBe(1);

      // Existing Payment record stays intact
      const storedPayment = await Payment.findById(payment._id);
      expect(storedPayment?.paymentAmount).toBe(12500);
      expect(storedPayment?.paymentStatus).toBe('COMPLETED');
    });

    it('rejects modification or deletion of financial audit records', async () => {
      const record = await FinancialAudit.create({
        action: 'PAYMENT_COLLECT',
        entityType: 'PAYMENT',
        entityId: payment._id.toString(),
        performedBy: staffUser._id,
        newValues: { paymentAmount: 12500 },
      });

      await expect(
        FinancialAudit.updateOne({ _id: record._id }, { $set: { reason: 'tamper' } }),
      ).rejects.toThrow(/append-only/i);

      await expect(FinancialAudit.findOneAndDelete({ _id: record._id })).rejects.toThrow(
        /append-only/i,
      );

      const delHttp = await request(app)
        .delete(`/api/v1/audit/financial/${record._id.toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delHttp.status).toBe(404);
    });
  });
});
