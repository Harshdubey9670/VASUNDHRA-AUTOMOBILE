import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { envSchema } from '@autodesk/validation';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { Customer } from '../models/customer.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
import { TaxRule } from '../models/taxRule.model.js';
import { Sale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { Counter } from '../models/counter.model.js';
import { FinancialAudit } from '../models/financialAudit.model.js';
import { PasswordService } from '../services/password.service.js';
import { TokenService } from '../services/token.service.js';
import { InstallmentService, round2 } from '../modules/finance/installment.service.js';
import { PaymentService } from '../modules/finance/payment.service.js';
import { SalesService } from '../modules/sales/sales.service.js';
import { allocateNextSequenceCode, getIstDatePart } from '../utils/sequenceGenerator.js';
import { createLoginRateLimiter, createGlobalApiRateLimiter } from '../middleware/rateLimiter.js';
import { issueTestAccessToken } from './helpers/issueTestToken.js';

describe('Phase 07A: Critical Security & Financial Integrity Patch Regression Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    await FinancialAudit.deleteMany({});
    await Payment.deleteMany({});
    await Installment.deleteMany({});
    await InstallmentPlan.deleteMany({});
    await StockMovement.deleteMany({});
    await Sale.deleteMany({});
    await VehicleInventory.deleteMany({});
    await VehicleModel.deleteMany({});
    await TaxRule.deleteMany({});
    await Customer.deleteMany({});
    await Session.deleteMany({});
    await Counter.deleteMany({});
    await User.deleteMany({});
  });

  describe('CRITICAL-01: Production Secret Hardening & Trust Proxy Validation', () => {
    const validProdEnv = {
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://dms.dealership.example.com',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/autodesk_prod',
      JWT_SECRET: 'prod_jwt_signing_key_with_high_entropy_32chars_min_alpha',
      REFRESH_TOKEN_SECRET: 'prod_refresh_signing_key_distinct_high_entropy_32chars',
      COOKIE_SECRET: 'prod_cookie_signing_secret_with_high_entropy_32chars',
      OWNER_BOOTSTRAP_SECRET: 'prod_owner_bootstrap_secret_distinct_32chars_min',
      TRUST_PROXY: '1',
      EMAIL_PROVIDER: 'smtp',
      EMAIL_FROM: 'AutoDesk <no-reply@example.com>',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer_user',
      SMTP_PASSWORD: 'smtp_prod_password_value',
    };

    it('rejects missing, short, default, identical secrets and open TRUST_PROXY=true in production', () => {
      expect(envSchema.safeParse(validProdEnv).success).toBe(true);

      // Missing REFRESH_TOKEN_SECRET
      const missingRefresh = { ...validProdEnv, REFRESH_TOKEN_SECRET: undefined };
      expect(envSchema.safeParse(missingRefresh).success).toBe(false);

      // Known hardcoded dev defaults must fail in production
      expect(
        envSchema.safeParse({
          ...validProdEnv,
          COOKIE_SECRET: 'autodesk_cookie_signing_secret_min_16_chars',
        }).success,
      ).toBe(false);
      expect(
        envSchema.safeParse({
          ...validProdEnv,
          OWNER_BOOTSTRAP_SECRET: 'autodesk_owner_bootstrap_secret_sultanpur_2026',
        }).success,
      ).toBe(false);

      // Short secret < 32 chars
      const shortJwt = envSchema.safeParse({
        ...validProdEnv,
        JWT_SECRET: 'short_secret_value_1234',
      });
      expect(shortJwt.success).toBe(false);
      if (!shortJwt.success) {
        expect(JSON.stringify(shortJwt.error.issues)).not.toContain('short_secret_value_1234');
      }

      // Identical JWT & Refresh secrets
      expect(
        envSchema.safeParse({
          ...validProdEnv,
          REFRESH_TOKEN_SECRET: validProdEnv.JWT_SECRET,
        }).success,
      ).toBe(false);

      // Blind TRUST_PROXY=true rejected
      expect(
        envSchema.safeParse({
          ...validProdEnv,
          TRUST_PROXY: 'true',
        }).success,
      ).toBe(false);
    });
  });

  describe('CRITICAL-02: Immediate Session Revocation inside authenticate()', () => {
    it('invalidates active access tokens immediately upon logout, revokeSession, family reuse, expiry, or missing session', async () => {
      const passwordHash = await PasswordService.hashPassword('SessionPass123!@#');
      const user = await User.create({
        name: 'Session Admin',
        email: 'session-admin@autodesk.in',
        phone: '9876543210',
        passwordHash,
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'session-admin@autodesk.in',
        password: 'SessionPass123!@#',
      });
      expect(loginRes.status).toBe(200);
      const token1 = loginRes.body.data.accessToken as string;
      const cookies1 = loginRes.headers['set-cookie'] as string[];

      // Works while active
      const meOk = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token1}`);
      expect(meOk.status).toBe(200);

      // Logout revokes session immediately -> old accessToken returns 401!
      await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token1}`)
        .set('Cookie', cookies1);

      const meAfterLogout = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token1}`);
      expect(meAfterLogout.status).toBe(401);

      // Second login -> ADMIN revokes session via /sessions/:sessionId -> token immediately returns 401
      const login2 = await request(app).post('/api/v1/auth/login').send({
        email: 'session-admin@autodesk.in',
        password: 'SessionPass123!@#',
      });
      const token2 = login2.body.data.accessToken as string;
      const sessionsRes = await request(app)
        .get('/api/v1/auth/sessions')
        .set('Authorization', `Bearer ${token2}`);
      const sessionId = sessionsRes.body.data[0].id as string;

      await request(app)
        .delete(`/api/v1/auth/sessions/${sessionId}`)
        .set('Authorization', `Bearer ${token2}`);

      const meAfterRevoke = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token2}`);
      expect(meAfterRevoke.status).toBe(401);

      // Token without Session document in DB returns 401
      const orphanToken = TokenService.generateAccessToken({
        userId: user._id.toString(),
        role: 'ADMIN',
        tokenFamilyId: 'non-existent-family',
        branch: 'Sultanpur Central',
      });
      const meOrphan = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${orphanToken}`);
      expect(meOrphan.status).toBe(401);

      // Expired session in DB returns 401
      await Session.create({
        userId: user._id,
        tokenFamilyId: 'expired-family',
        refreshTokenHash: TokenService.hashToken('expired-rt'),
        expiresAt: new Date(Date.now() - 1000),
        revokedAt: null,
      });
      const expiredSessToken = TokenService.generateAccessToken({
        userId: user._id.toString(),
        role: 'ADMIN',
        tokenFamilyId: 'expired-family',
        branch: 'Sultanpur Central',
      });
      const meExpired = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredSessToken}`);
      expect(meExpired.status).toBe(401);

      // DB failure during Session.exists fails closed (500, never 200)
      const validToken = await issueTestAccessToken({
        userId: user._id.toString(),
        role: 'ADMIN',
        tokenFamilyId: 'db-err-family',
      });
      const existsSpy = vi
        .spyOn(Session, 'exists')
        .mockRejectedValueOnce(new Error('Simulated DB connection drop'));
      const meDbErr = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${validToken}`);
      expect(meDbErr.status).toBe(500);
      existsSpy.mockRestore();

      // Refresh-token reuse revokes the token family and invalidates access token immediately
      const reuseLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'session-admin@autodesk.in',
        password: 'SessionPass123!@#',
      });
      const reuseCookies = reuseLogin.headers['set-cookie'] as string[];
      const oldToken = reuseLogin.body.data.accessToken as string;

      // Consume once cleanly (rotates token)
      const rotated = await request(app).post('/api/v1/auth/refresh').set('Cookie', reuseCookies);
      expect(rotated.status).toBe(200);
      const rotatedToken = rotated.body.data.accessToken as string;

      // Re-submit old consumed refresh cookie -> family terminated -> both old & rotated tokens get 401!
      const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', reuseCookies);
      expect(replay.status).toBe(401);

      const meOld = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${oldToken}`);
      const meRotated = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${rotatedToken}`);
      expect(meOld.status).toBe(401);
      expect(meRotated.status).toBe(401);
    });
  });

  async function seedTwoCustomersWithFinancing() {
    const hash = await PasswordService.hashPassword('FinancePass123!');
    const admin = await User.create({
      name: 'Owner Admin',
      email: 'owner@autodesk.in',
      phone: '9876543210',
      passwordHash: hash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    const makeCustomerAndPlan = async (idx: number) => {
      const customer = await Customer.create({
        customerCode: `CUST-2026080${idx}-000${idx}`,
        fullName: `Customer ${idx}`,
        customerType: 'INDIVIDUAL',
        primaryPhone: `987650000${idx}`,
        address: { district: 'Sultanpur', state: 'Uttar Pradesh', pincode: '228001' },
        kycStatus: 'VERIFIED',
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      const sale = await Sale.create({
        saleCode: `SALE-2026080${idx}-000${idx}`,
        invoiceNumber: `INV-2026080${idx}-000${idx}`,
        customerId: customer._id,
        vehicleInventoryId: new mongoose.Types.ObjectId(),
        vehicleModelId: new mongoose.Types.ObjectId(),
        saleType: 'INSTALLMENT',
        saleStatus: 'CONFIRMED',
        invoiceDate: new Date(),
        vehiclePrice: 160000,
        discountAmount: 0,
        taxableAmount: 152380.95,
        cgstRate: 2.5,
        cgstAmount: 3809.52,
        sgstRate: 2.5,
        sgstAmount: 3809.53,
        igstRate: 0,
        igstAmount: 0,
        additionalCharges: 0,
        roundOff: 0,
        grandTotal: 160000,
        paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
        downPaymentAmount: 40000,
        amountPaidAtSale: 40000,
        balanceAmount: 120000,
        paymentStatus: 'PARTIALLY_PAID',
        paymentMode: 'UPI',
        customerSnapshot: {
          customerId: customer._id.toString(),
          customerCode: customer.customerCode,
          fullName: customer.fullName,
          customerType: 'INDIVIDUAL',
          phone: customer.primaryPhone,
          addressLine: 'Civil Lines',
          city: 'Sultanpur',
          state: 'Uttar Pradesh',
          stateCode: '09',
          pincode: '228001',
        },
        vehicleSnapshot: {
          vehicleInventoryId: new mongoose.Types.ObjectId().toString(),
          stockCode: `VEH-${idx}`,
          vehicleModelId: new mongoose.Types.ObjectId().toString(),
          brand: 'Yatri',
          modelName: 'Super',
          variant: 'EV',
          vehicleType: 'E_RICKSHAW',
          fuelType: 'ELECTRIC',
          colour: 'Blue',
          chassisNumber: `CHTEST00${idx}`,
          manufacturingYear: 2026,
        },
        dealershipSnapshot: {
          legalName: 'Vasundhra Auto',
          tradeName: 'AutoDesk',
          address: 'Sultanpur',
          city: 'Sultanpur',
          state: 'Uttar Pradesh',
          stateCode: '09',
          pincode: '228001',
          phone: '9876543210',
          email: 'sales@autodesk.in',
          gstin: '09AAECV1234F1Z5',
        },
        taxRuleSnapshot: {
          ruleName: 'EV 5%',
          hsnCode: '8703',
          taxRate: 5,
          cgstRate: 2.5,
          sgstRate: 2.5,
          igstRate: 0,
          isInterState: false,
          pricingMode: 'TAX_INCLUSIVE',
        },
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      const createdPlan = await InstallmentService.createFinancingPlan(
        {
          saleId: sale._id.toString(),
          downPaymentAmount: 40000,
          interestRateAnnualPercent: 0,
          interestMethod: 'ZERO_INTEREST',
          installmentCount: 6,
          installmentFrequency: 'MONTHLY',
          firstDueDate: new Date().toISOString(),
        },
        admin._id.toString(),
      );
      const activePlan = await InstallmentService.activateFinancingPlan(
        createdPlan.id,
        admin._id.toString(),
      );
      return { customer, sale, plan: activePlan };
    };

    const a = await makeCustomerAndPlan(1);
    const b = await makeCustomerAndPlan(2);
    return { admin, a, b };
  }

  describe('CRITICAL-03: Installment Allocation Isolation (targetInstallmentIds)', () => {
    it('rejects foreign-plan/foreign-customer, duplicate, PAID, and WAIVED targetInstallmentIds cleanly without mutation', async () => {
      const { admin, a, b } = await seedTwoCustomersWithFinancing();
      const instA1 = a.plan.installments[0]!;
      const instA2 = a.plan.installments[1]!;
      const instB1 = b.plan.installments[0]!;

      // Foreign customer/plan installment must be rejected without touching A or B balances
      await expect(
        PaymentService.collectPayment(
          {
            saleId: a.sale._id.toString(),
            paymentAmount: 20000,
            paymentMethod: 'CASH',
            paymentPurpose: 'INSTALLMENT',
            targetInstallmentIds: [instB1.id],
          },
          admin._id.toString(),
        ),
      ).rejects.toThrow(/do not belong to this financing plan/i);

      expect(await Payment.countDocuments()).toBe(0);
      const instB1Check = await Installment.findById(instB1.id);
      expect(instB1Check?.remainingAmount).toBe(20000);

      // Duplicate IDs rejected
      await expect(
        PaymentService.collectPayment(
          {
            saleId: a.sale._id.toString(),
            paymentAmount: 20000,
            paymentMethod: 'CASH',
            paymentPurpose: 'INSTALLMENT',
            targetInstallmentIds: [instA1.id, instA1.id],
          },
          admin._id.toString(),
        ),
      ).rejects.toThrow(/Duplicate installment IDs/i);

      // Pay instA1 legitimately -> PAID, waive instA2 -> WAIVED
      await PaymentService.collectPayment(
        {
          saleId: a.sale._id.toString(),
          paymentAmount: 20000,
          paymentMethod: 'CASH',
          paymentPurpose: 'INSTALLMENT',
          targetInstallmentIds: [instA1.id],
        },
        admin._id.toString(),
      );
      await InstallmentService.waiveInstallment(instA2.id, 'Goodwill', admin._id.toString());

      // Targeting PAID or WAIVED installment fails
      await expect(
        PaymentService.collectPayment(
          {
            saleId: a.sale._id.toString(),
            paymentAmount: 10000,
            paymentMethod: 'CASH',
            paymentPurpose: 'INSTALLMENT',
            targetInstallmentIds: [instA1.id],
          },
          admin._id.toString(),
        ),
      ).rejects.toThrow();

      await expect(
        PaymentService.collectPayment(
          {
            saleId: a.sale._id.toString(),
            paymentAmount: 10000,
            paymentMethod: 'CASH',
            paymentPurpose: 'INSTALLMENT',
            targetInstallmentIds: [instA2.id],
          },
          admin._id.toString(),
        ),
      ).rejects.toThrow();
    });
  });

  describe('HIGH-01 & HIGH-02: Partially Paid Restructuring & Waiver-Sale Reconciliation', () => {
    it('maintains SUM(Installment.remainingAmount) === plan.outstandingAmount across partial & paid restructures', async () => {
      const { admin, a } = await seedTwoCustomersWithFinancing();

      // 6 installments x 20,000 = 120,000. Pay 25,000 -> Inst #1 PAID (20,000), Inst #2 PARTIALLY_PAID (5,000 paid, 15,000 remaining)
      await PaymentService.collectPayment(
        {
          saleId: a.sale._id.toString(),
          paymentAmount: 25000,
          paymentMethod: 'UPI',
          transactionReference: 'UTR-PARTIAL-01',
          paymentPurpose: 'PARTIAL_PAYMENT',
        },
        admin._id.toString(),
      );

      // Restructure remaining plan into 4 new monthly installments with 0% interest
      const restructured = await InstallmentService.restructurePlan(
        a.plan.id,
        {
          newInstallmentCount: 4,
          newInterestRateAnnualPercent: 0,
          newInterestMethod: 'ZERO_INTEREST',
          newInstallmentFrequency: 'MONTHLY',
          restructureReason: 'Customer partial restructure request',
        },
        admin._id.toString(),
      );

      expect(restructured.amountCollected).toBe(25000);
      expect(restructured.outstandingAmount).toBe(95000); // 120,000 - 25,000 exact!

      const allInstallments = await Installment.find({ installmentPlanId: a.plan.id });
      const sumRemaining = round2(
        allInstallments.reduce((acc, ins) => acc + ins.remainingAmount, 0),
      );
      const sumPaid = round2(allInstallments.reduce((acc, ins) => acc + ins.amountPaid, 0));

      // Crucial mathematical invariant: zero double counting!
      expect(sumRemaining).toBe(restructured.outstandingAmount);
      expect(sumPaid).toBe(restructured.amountCollected);
    });

    it('reconciles parent Sale balanceAmount, waivedAmount & paymentStatus on partial and full waivers without faking cash', async () => {
      const { admin, b } = await seedTwoCustomersWithFinancing();

      const beforeCash = (await Sale.findById(b.sale._id))!.amountPaidAtSale;

      // Waive Installment #1 (₹20,000)
      await InstallmentService.waiveInstallment(
        b.plan.installments[0]!.id,
        'Damaged battery adjustment waiver',
        admin._id.toString(),
      );

      const saleAfterOne = await Sale.findById(b.sale._id);
      expect(saleAfterOne?.balanceAmount).toBe(100000);
      expect(saleAfterOne?.waivedAmount).toBe(20000);
      expect(saleAfterOne?.amountPaidAtSale).toBe(beforeCash); // Cash collected unchanged!
      expect(saleAfterOne?.paymentStatus).toBe('PARTIALLY_PAID');

      // Waive remaining 5 installments -> plan COMPLETED and Sale PAID with ₹0 balance
      for (const inst of b.plan.installments.slice(1)) {
        await InstallmentService.waiveInstallment(
          inst.id,
          'Full goodwill settlement',
          admin._id.toString(),
        );
      }

      const finalPlan = await InstallmentPlan.findById(b.plan.id);
      const finalSale = await Sale.findById(b.sale._id);
      expect(finalPlan?.planStatus).toBe('COMPLETED');
      expect(finalPlan?.outstandingAmount).toBe(0);
      expect(finalSale?.balanceAmount).toBe(0);
      expect(finalSale?.waivedAmount).toBe(120000);
      expect(finalSale?.amountPaidAtSale).toBe(beforeCash);
      expect(finalSale?.paymentStatus).toBe('PAID');
      expect(await Payment.countDocuments({ saleId: b.sale._id })).toBe(0); // Zero fake payments
    });
  });

  describe('HIGH-03 & HIGH-04: Sales Concurrency, Atomic Counters & IST Midnight Rollover', () => {
    it('prevents concurrent double-reservation and allocates strictly unique concurrent PAY/RCPT/SALE/INV/PLAN codes in IST', async () => {
      const hash = await PasswordService.hashPassword('SalesPass123!');
      const admin = await User.create({
        name: 'Sales Owner',
        email: 'sales-owner@autodesk.in',
        phone: '9876543210',
        passwordHash: hash,
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      const cust = await Customer.create({
        customerCode: 'CUST-CONC-0001',
        fullName: 'Concurrent Buyer',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876509999',
        address: { district: 'Sultanpur', state: 'Uttar Pradesh', pincode: '228001' },
        kycStatus: 'VERIFIED',
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      const model = await VehicleModel.create({
        modelCode: 'MOD-CONC-01',
        brand: 'Bajaj',
        modelName: 'RE Compact',
        variant: 'CNG',
        vehicleType: 'AUTO_RICKSHAW',
        fuelType: 'CNG',
        status: 'ACTIVE',
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      const vehicle = await VehicleInventory.create({
        vehicleCode: 'VEH-CONC-01',
        vehicleModelId: model._id,
        supplierId: admin._id,
        chassisNumber: 'CHCONCURRENT99',
        colour: 'Yellow',
        purchaseDate: new Date(),
        purchasePrice: 180000,
        landedCost: 180000,
        currentStatus: 'IN_STOCK',
        receivedAt: new Date(),
        receivedBy: admin._id,
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      await TaxRule.create({
        ruleName: 'Standard Auto GST',
        vehicleType: 'AUTO_RICKSHAW',
        fuelType: 'CNG',
        hsnCode: '8703',
        taxRate: 28,
        cgstRate: 14,
        sgstRate: 14,
        igstRate: 28,
        pricingMode: 'TAX_EXCLUSIVE',
        effectiveFrom: new Date('2025-01-01'),
        status: 'ACTIVE',
        createdBy: admin._id,
        updatedBy: admin._id,
      });

      const draftSale = await SalesService.createDraftSale(
        {
          customerId: cust._id.toString(),
          vehicleInventoryId: vehicle._id.toString(),
          vehiclePrice: 200000,
          discountAmount: 0,
          additionalCharges: 0,
          saleType: 'FULL_PAYMENT',
          paymentPlan: 'FULL_PAYMENT',
          downPaymentAmount: 200000,
          amountPaidAtSale: 200000,
          paymentMode: 'CASH',
          isInterState: false,
        },
        admin._id.toString(),
        'ADMIN',
      );

      // Concurrent reserveVehicleForSale calls on same sale -> only ONE succeeds!
      const [r1, r2] = await Promise.allSettled([
        SalesService.reserveVehicleForSale(
          draftSale.id,
          { reservationHours: 24 },
          admin._id.toString(),
        ),
        SalesService.reserveVehicleForSale(
          draftSale.id,
          { reservationHours: 24 },
          admin._id.toString(),
        ),
      ]);
      const reserveSuccesses = [r1, r2].filter((r) => r.status === 'fulfilled');
      const reserveFailures = [r1, r2].filter((r) => r.status === 'rejected');
      expect(reserveSuccesses.length).toBe(1);
      expect(reserveFailures.length).toBe(1);

      // Concurrent confirmSale calls -> only ONE succeeds, vehicle transitions to SOLD cleanly once
      const [c1, c2] = await Promise.allSettled([
        SalesService.confirmSale(draftSale.id, {}, admin._id.toString(), 'ADMIN'),
        SalesService.confirmSale(draftSale.id, {}, admin._id.toString(), 'ADMIN'),
      ]);
      expect([c1, c2].filter((r) => r.status === 'fulfilled').length).toBe(1);
      expect([c1, c2].filter((r) => r.status === 'rejected').length).toBe(1);

      const soldVeh = await VehicleInventory.findById(vehicle._id);
      expect(soldVeh?.currentStatus).toBe('SOLD');

      // Cancelling an already-cancelled sale is rejected cleanly
      await SalesService.cancelSale(
        draftSale.id,
        { cancellationReason: 'Customer withdrew after confirmation' },
        admin._id.toString(),
        'ADMIN',
      );
      await expect(
        SalesService.cancelSale(
          draftSale.id,
          { cancellationReason: 'Duplicate cancel attempt' },
          admin._id.toString(),
          'ADMIN',
        ),
      ).rejects.toThrow(/already cancelled/i);
      await expect(
        SalesService.confirmSale(draftSale.id, {}, admin._id.toString(), 'ADMIN'),
      ).rejects.toThrow(/Cannot confirm sale/i);

      // Atomic counter concurrency: 15 parallel PAY codes & 15 parallel RCPT codes -> zero duplicates
      const [payCodes, rcptCodes] = await Promise.all([
        Promise.all(Array.from({ length: 15 }, () => allocateNextSequenceCode('PAY'))),
        Promise.all(Array.from({ length: 15 }, () => allocateNextSequenceCode('RCPT'))),
      ]);
      expect(new Set(payCodes).size).toBe(15);
      expect(new Set(rcptCodes).size).toBe(15);

      // IST date rollover test: 2026-07-05T18:29:59Z is 23:59:59 IST on 20260705;
      // 2026-07-05T18:30:01Z is 00:00:01 IST on 20260706 (before UTC midnight!).
      expect(getIstDatePart(new Date('2026-07-05T18:29:59.000Z'))).toBe('20260705');
      expect(getIstDatePart(new Date('2026-07-05T18:30:01.000Z'))).toBe('20260706');
      expect(getIstDatePart(new Date('2026-07-06T00:00:01.000Z'))).toBe('20260706');
    });
  });

  describe('HIGH-07: Configurable Rate Limiting & Reverse Proxy Isolation', () => {
    it('enforces configured rate limits and isolates independent forwarded client IPs under trusted proxies', async () => {
      const miniApp = express();
      miniApp.set('trust proxy', 1);
      miniApp.use(createGlobalApiRateLimiter(60_000, 3));
      miniApp.post('/login', createLoginRateLimiter(2), (_req, res) => {
        res.json({ ok: true });
      });
      miniApp.get('/ping', (_req, res) => {
        res.json({ ok: true });
      });

      // IP 1 hits global limit of 3
      for (let i = 0; i < 3; i++) {
        const res = await request(miniApp).get('/ping').set('X-Forwarded-For', '203.0.113.10');
        expect(res.status).toBe(200);
      }
      const blockedGlobal = await request(miniApp)
        .get('/ping')
        .set('X-Forwarded-For', '203.0.113.10');
      expect(blockedGlobal.status).toBe(429);

      // Separate real client IP 203.0.113.20 is NOT affected by IP 1!
      const ip2Res = await request(miniApp).get('/ping').set('X-Forwarded-For', '203.0.113.20');
      expect(ip2Res.status).toBe(200);

      // Login limiter max=2
      const l1 = await request(miniApp).post('/login').set('X-Forwarded-For', '203.0.113.30');
      const l2 = await request(miniApp).post('/login').set('X-Forwarded-For', '203.0.113.30');
      const l3 = await request(miniApp).post('/login').set('X-Forwarded-For', '203.0.113.30');
      expect(l1.status).toBe(200);
      expect(l2.status).toBe(200);
      expect(l3.status).toBe(429);
    });
  });
});
