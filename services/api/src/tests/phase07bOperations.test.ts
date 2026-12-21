import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Server } from 'node:http';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { envSchema } from '@autodesk/validation';
import { createApp } from '../app.js';
import { startApplication } from '../bootstrap.js';
import { dbConnection } from '../database/connection.js';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
import { Sale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { SchedulerLock } from '../models/schedulerLock.model.js';
import { SchedulerExecution } from '../models/schedulerExecution.model.js';
import { PasswordResetToken } from '../models/passwordReset.model.js';
import { PasswordService } from '../services/password.service.js';
import { SchedulerCoordinator } from '../services/scheduler.service.js';
import {
  EmailProviderClient,
  EmailService,
  validateEmailSettings,
  type EmailTransportProvider,
} from '../services/email.service.js';
import { InstallmentSchedulerService } from '../modules/finance/installmentScheduler.service.js';
import { addPeriodsToDate } from '../modules/finance/installment.service.js';
import { SalesService } from '../modules/sales/sales.service.js';
import { TaxService } from '../modules/sales/tax.service.js';
import { config } from '../config/env.js';

describe('Phase 07B: Production Operations, Scheduler, Email & Lifecycle Tests', () => {
  const originalTz = process.env.TZ;

  beforeEach(async () => {
    EmailService.clearMockOutbox();
    await SchedulerExecution.deleteMany({});
    await SchedulerLock.deleteMany({});
    await AuditLog.deleteMany({});
    await PasswordResetToken.deleteMany({});
    await Installment.deleteMany({});
    await InstallmentPlan.deleteMany({});
    await StockMovement.deleteMany({});
    await Sale.deleteMany({});
    await VehicleInventory.deleteMany({});
    await VehicleModel.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});
  });

  afterEach(() => {
    process.env.TZ = originalTz;
    vi.restoreAllMocks();
  });

  describe('HIGH-05: Automated Scheduler, Distributed Locks, IST Boundaries & Reservations', () => {
    it('marks eligible overdue installments using Asia/Kolkata boundaries even under TZ=UTC, leaves PAID/WAIVED untouched, and is idempotent', async () => {
      process.env.TZ = 'UTC';

      const owner = await User.create({
        name: 'Owner Scheduler',
        email: 'sched.owner@autodesk.in',
        phone: '9876543211',
        passwordHash: await PasswordService.hashPassword('Password123!'),
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      const customer = await Customer.create({
        customerCode: 'CUST-SCHED-01',
        fullName: 'Suresh Tiwari',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876543201',
        address: {
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
          pincode: '228001',
        },
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const sale = await Sale.create({
        saleCode: 'SALE-SCHED-01',
        customerId: customer._id,
        vehicleInventoryId: new mongoose.Types.ObjectId(),
        vehicleModelId: new mongoose.Types.ObjectId(),
        saleType: 'INSTALLMENT',
        saleStatus: 'CONFIRMED',
        invoiceNumber: 'INV-SCHED-01',
        invoiceDate: new Date('2026-01-01T06:00:00.000Z'),
        vehiclePrice: 120000,
        discountAmount: 0,
        taxableAmount: 114285.71,
        taxRate: 5,
        cgstRate: 2.5,
        cgstAmount: 2857.14,
        sgstRate: 2.5,
        sgstAmount: 2857.14,
        igstRate: 0,
        igstAmount: 0,
        additionalCharges: 0,
        roundOff: 0.01,
        grandTotal: 120000,
        paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
        downPaymentAmount: 20000,
        amountPaidAtSale: 20000,
        balanceAmount: 100000,
        paymentStatus: 'PARTIALLY_PAID',
        paymentMode: 'CASH',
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
          stockCode: 'VEH-SCHED-01',
          vehicleModelId: new mongoose.Types.ObjectId().toString(),
          brand: 'Yatri',
          modelName: 'Auto EV',
          variant: 'LX',
          vehicleType: 'E_RICKSHAW',
          fuelType: 'ELECTRIC',
          colour: 'Blue',
          chassisNumber: 'CHSSCHED01',
          manufacturingYear: 2026,
        },
        dealershipSnapshot: TaxService.getDefaultDealershipSnapshot(),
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
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const plan = await InstallmentPlan.create({
        saleId: sale._id,
        customerId: customer._id,
        planCode: 'PLAN-SCHED-01',
        principalAmount: 100000,
        interestRateAnnualPercent: 0,
        interestMethod: 'ZERO_INTEREST',
        totalInterestAmount: 0,
        totalPayableAmount: 100000,
        downPaymentAmount: 20000,
        installmentCount: 4,
        installmentFrequency: 'MONTHLY',
        firstDueDate: new Date('2026-01-31T00:00:00.000+05:30'),
        lastDueDate: new Date('2026-04-30T00:00:00.000+05:30'),
        amountCollected: 25000,
        outstandingAmount: 75000,
        planStatus: 'ACTIVE',
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      // Reference time: 2026-12-10T19:00:00.000Z === 2026-12-11T00:30:00.000+05:30 (IST Dec 11!)
      const referenceUtcAtIstMidnightPast = new Date('2026-12-10T19:00:00.000Z');

      const [pastDue, paidDue, waivedDue, todayDueIst, futureDue] = await Installment.create([
        {
          installmentPlanId: plan._id,
          saleId: sale._id,
          customerId: customer._id,
          installmentNumber: 1,
          dueDate: new Date('2026-12-10T10:00:00.000+05:30'),
          principalDue: 25000,
          interestDue: 0,
          totalDue: 25000,
          amountPaid: 0,
          remainingAmount: 25000,
          installmentStatus: 'UPCOMING',
        },
        {
          installmentPlanId: plan._id,
          saleId: sale._id,
          customerId: customer._id,
          installmentNumber: 2,
          dueDate: new Date('2026-12-01T10:00:00.000+05:30'),
          principalDue: 25000,
          interestDue: 0,
          totalDue: 25000,
          amountPaid: 25000,
          remainingAmount: 0,
          installmentStatus: 'PAID',
        },
        {
          installmentPlanId: plan._id,
          saleId: sale._id,
          customerId: customer._id,
          installmentNumber: 3,
          dueDate: new Date('2026-12-02T10:00:00.000+05:30'),
          principalDue: 25000,
          interestDue: 0,
          totalDue: 25000,
          amountPaid: 0,
          remainingAmount: 0,
          installmentStatus: 'WAIVED',
        },
        {
          installmentPlanId: plan._id,
          saleId: sale._id,
          customerId: customer._id,
          installmentNumber: 4,
          // 2026-12-11T09:00 IST -> DUE today on IST Dec 11 even though UTC clock is Dec 10!
          dueDate: new Date('2026-12-11T09:00:00.000+05:30'),
          principalDue: 25000,
          interestDue: 0,
          totalDue: 25000,
          amountPaid: 0,
          remainingAmount: 25000,
          installmentStatus: 'UPCOMING',
        },
        {
          installmentPlanId: plan._id,
          saleId: sale._id,
          customerId: customer._id,
          installmentNumber: 5,
          dueDate: new Date('2026-12-20T09:00:00.000+05:30'),
          principalDue: 25000,
          interestDue: 0,
          totalDue: 25000,
          amountPaid: 0,
          remainingAmount: 25000,
          installmentStatus: 'UPCOMING',
        },
      ]);

      // Verify month-end helper preserves Feb 28 for Jan 31
      const jan31 = new Date(2026, 0, 31);
      const febTarget = addPeriodsToDate(jan31, 'MONTHLY', 1);
      expect(febTarget.getMonth()).toBe(1);
      expect(febTarget.getDate()).toBe(28);

      const firstRun = await InstallmentSchedulerService.checkAndMarkOverdueInstallments(
        referenceUtcAtIstMidnightPast,
      );
      expect(firstRun.overdueInstallmentsCount).toBe(1);
      expect(firstRun.dueInstallmentsCount).toBe(1);
      expect(firstRun.updatedPlansCount).toBe(1);
      expect(firstRun.businessDateIst).toBe('20261211');

      const [rePast, rePaid, reWaived, reToday, reFuture, rePlan] = await Promise.all([
        Installment.findById(pastDue._id),
        Installment.findById(paidDue._id),
        Installment.findById(waivedDue._id),
        Installment.findById(todayDueIst._id),
        Installment.findById(futureDue._id),
        InstallmentPlan.findById(plan._id),
      ]);

      expect(rePast?.installmentStatus).toBe('OVERDUE');
      expect(rePaid?.installmentStatus).toBe('PAID');
      expect(reWaived?.installmentStatus).toBe('WAIVED');
      expect(reToday?.installmentStatus).toBe('DUE');
      expect(reFuture?.installmentStatus).toBe('UPCOMING');
      expect(rePlan?.planStatus).toBe('OVERDUE');
      expect(rePlan?.outstandingAmount).toBe(75000);

      const auditsAfterFirst = await AuditLog.countDocuments({
        targetEntity: 'InstallmentScheduler',
      });
      expect(auditsAfterFirst).toBe(1);

      // Second run at same reference date must be completely idempotent with zero new audit records
      const secondRun = await InstallmentSchedulerService.checkAndMarkOverdueInstallments(
        referenceUtcAtIstMidnightPast,
      );
      expect(secondRun.overdueInstallmentsCount).toBe(0);
      expect(secondRun.dueInstallmentsCount).toBe(0);
      expect(secondRun.updatedPlansCount).toBe(0);

      const auditsAfterSecond = await AuditLog.countDocuments({
        targetEntity: 'InstallmentScheduler',
      });
      expect(auditsAfterSecond).toBe(1);
    });

    it('releases expired reservations atomically without touching confirmed or newer reservations', async () => {
      const owner = await User.create({
        name: 'Sales Owner',
        email: 'sales.owner@autodesk.in',
        phone: '9876543222',
        passwordHash: await PasswordService.hashPassword('Password123!'),
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      const customer = await Customer.create({
        customerCode: 'CUST-RES-01',
        fullName: 'Ramesh Patel',
        customerType: 'INDIVIDUAL',
        primaryPhone: '9876543221',
        address: {
          district: 'Sultanpur',
          state: 'Uttar Pradesh',
          pincode: '228001',
        },
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const model = await VehicleModel.create({
        modelCode: 'VM-RES-01',
        vehicleType: 'E_RICKSHAW',
        brand: 'Mahindra',
        modelName: 'Treo Yaari',
        variant: 'SFT',
        fuelType: 'ELECTRIC',
        status: 'ACTIVE',
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const [vehExpired, vehConfirmed] = await VehicleInventory.create([
        {
          vehicleCode: 'VEH-RES-EXP',
          vehicleModelId: model._id,
          supplierId: new mongoose.Types.ObjectId(),
          chassisNumber: 'CHSEXP9991',
          colour: 'Yellow',
          purchaseDate: new Date(),
          purchasePrice: 110000,
          additionalCosts: 0,
          landedCost: 110000,
          currentStatus: 'RESERVED',
          receivedAt: new Date(),
          receivedBy: owner._id,
          createdBy: owner._id,
          updatedBy: owner._id,
        },
        {
          vehicleCode: 'VEH-RES-CONF',
          vehicleModelId: model._id,
          supplierId: new mongoose.Types.ObjectId(),
          chassisNumber: 'CHSCONF9992',
          colour: 'White',
          purchaseDate: new Date(),
          purchasePrice: 110000,
          additionalCosts: 0,
          landedCost: 110000,
          currentStatus: 'SOLD',
          receivedAt: new Date(),
          receivedBy: owner._id,
          createdBy: owner._id,
          updatedBy: owner._id,
        },
      ]);

      const snapshotBase = {
        customerSnapshot: {
          customerId: customer._id.toString(),
          customerCode: customer.customerCode,
          fullName: customer.fullName,
          customerType: 'INDIVIDUAL' as const,
          phone: customer.primaryPhone,
          addressLine: 'Civil Lines',
          city: 'Sultanpur',
          state: 'Uttar Pradesh',
          stateCode: '09',
          pincode: '228001',
        },
        dealershipSnapshot: TaxService.getDefaultDealershipSnapshot(),
        taxRuleSnapshot: {
          ruleName: 'EV 5%',
          hsnCode: '8703',
          taxRate: 5,
          cgstRate: 2.5,
          sgstRate: 2.5,
          igstRate: 0,
          isInterState: false,
          pricingMode: 'TAX_INCLUSIVE' as const,
        },
      };

      const expiredSale = await Sale.create({
        saleCode: 'SALE-EXP-01',
        customerId: customer._id,
        vehicleInventoryId: vehExpired._id,
        vehicleModelId: model._id,
        saleType: 'FULL_PAYMENT',
        saleStatus: 'RESERVED',
        reservedAt: new Date(Date.now() - 72 * 3600000),
        reservedUntil: new Date(Date.now() - 1000),
        reservedBy: owner._id,
        reservationReference: 'RES-EXPIRED-1',
        invoiceDate: new Date(),
        vehiclePrice: 150000,
        discountAmount: 0,
        taxableAmount: 142857.14,
        taxRate: 5,
        cgstRate: 2.5,
        cgstAmount: 3571.43,
        sgstRate: 2.5,
        sgstAmount: 3571.43,
        igstRate: 0,
        igstAmount: 0,
        additionalCharges: 0,
        roundOff: 0,
        grandTotal: 150000,
        paymentPlan: 'FULL_PAYMENT',
        downPaymentAmount: 150000,
        amountPaidAtSale: 0,
        balanceAmount: 150000,
        paymentStatus: 'UNPAID',
        paymentMode: 'NOT_RECORDED',
        vehicleSnapshot: {
          vehicleInventoryId: vehExpired._id.toString(),
          stockCode: vehExpired.vehicleCode,
          vehicleModelId: model._id.toString(),
          chassisNumber: vehExpired.chassisNumber,
          modelName: model.modelName,
          brand: model.brand,
          variant: model.variant || 'SFT',
          colour: vehExpired.colour,
          vehicleType: model.vehicleType,
          fuelType: model.fuelType,
          manufacturingYear: 2026,
        },
        ...snapshotBase,
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const confirmedSaleWithOldDate = await Sale.create({
        saleCode: 'SALE-CONF-02',
        invoiceNumber: 'INV-CONF-02',
        customerId: customer._id,
        vehicleInventoryId: vehConfirmed._id,
        vehicleModelId: model._id,
        saleType: 'FULL_PAYMENT',
        saleStatus: 'CONFIRMED',
        reservedAt: new Date(Date.now() - 96 * 3600000),
        reservedUntil: new Date(Date.now() - 24 * 3600000),
        reservedBy: owner._id,
        reservationReference: 'RES-CONF-2',
        invoiceDate: new Date(),
        vehiclePrice: 150000,
        discountAmount: 0,
        taxableAmount: 142857.14,
        taxRate: 5,
        cgstRate: 2.5,
        cgstAmount: 3571.43,
        sgstRate: 2.5,
        sgstAmount: 3571.43,
        igstRate: 0,
        igstAmount: 0,
        additionalCharges: 0,
        roundOff: 0,
        grandTotal: 150000,
        paymentPlan: 'FULL_PAYMENT',
        downPaymentAmount: 150000,
        amountPaidAtSale: 150000,
        balanceAmount: 0,
        paymentStatus: 'PAID',
        paymentMode: 'UPI',
        vehicleSnapshot: {
          vehicleInventoryId: vehConfirmed._id.toString(),
          stockCode: vehConfirmed.vehicleCode,
          vehicleModelId: model._id.toString(),
          chassisNumber: vehConfirmed.chassisNumber,
          modelName: model.modelName,
          brand: model.brand,
          variant: model.variant || 'SFT',
          colour: vehConfirmed.colour,
          vehicleType: model.vehicleType,
          fuelType: model.fuelType,
          manufacturingYear: 2026,
        },
        ...snapshotBase,
        createdBy: owner._id,
        updatedBy: owner._id,
      });

      const res = await SalesService.checkAndReleaseExpiredReservations();
      expect(res.releasedCount).toBe(1);

      const updatedExpSale = await Sale.findById(expiredSale._id);
      const updatedExpVeh = await VehicleInventory.findById(vehExpired._id);
      const updatedConfSale = await Sale.findById(confirmedSaleWithOldDate._id);
      const updatedConfVeh = await VehicleInventory.findById(vehConfirmed._id);

      expect(updatedExpSale?.saleStatus).toBe('DRAFT');
      expect(updatedExpVeh?.currentStatus).toBe('IN_STOCK');
      expect(updatedConfSale?.saleStatus).toBe('CONFIRMED');
      expect(updatedConfVeh?.currentStatus).toBe('SOLD');
    });

    it('enforces distributed locking between two API instances, recovers expired locks, records failures, and supports graceful shutdown', async () => {
      let releaseFirstJob: () => void = () => {};
      const slowGate = new Promise<void>((resolve) => {
        releaseFirstJob = resolve;
      });

      const schedulerA = new SchedulerCoordinator({
        instanceId: 'api-instance-a',
        enabled: true,
        timezone: 'Asia/Kolkata',
        lockTtlMs: 30_000,
        maxRetries: 1,
        overdueRunner: async () => {
          await slowGate;
          return { overdueInstallmentsCount: 2, updatedPlansCount: 1 };
        },
      });

      const schedulerB = new SchedulerCoordinator({
        instanceId: 'api-instance-b',
        enabled: true,
        timezone: 'Asia/Kolkata',
        lockTtlMs: 30_000,
        maxRetries: 1,
        overdueRunner: async () => ({ overdueInstallmentsCount: 99 }),
      });

      // Start instance A job without resolving yet
      const runA = schedulerA.runJob('OVERDUE_INSTALLMENTS_SWEEP');

      // Wait until SchedulerLock row exists
      await vi.waitFor(async () => {
        const lock = await SchedulerLock.findById('OVERDUE_INSTALLMENTS_SWEEP');
        expect(lock?.ownerInstanceId).toBe('api-instance-a');
      });

      // Concurrent instance B cannot acquire the same lock
      const runB = await schedulerB.runJob('OVERDUE_INSTALLMENTS_SWEEP');
      expect(runB.executed).toBe(false);
      expect(runB.reason).toBe('LOCK_HELD_BY_OTHER_INSTANCE');

      // Overlapping call on same instance A is blocked by overlap guard
      const runAOverlap = await schedulerA.runJob('OVERDUE_INSTALLMENTS_SWEEP');
      expect(runAOverlap.executed).toBe(false);
      expect(runAOverlap.reason).toBe('OVERLAP_GUARD');

      // Finish A and verify execution history and graceful stop
      releaseFirstJob();
      const outcomeA = await runA;
      expect(outcomeA.executed).toBe(true);
      expect(outcomeA.status).toBe('SUCCESS');

      const execDoc = await SchedulerExecution.findById(outcomeA.executionId);
      expect(execDoc?.status).toBe('SUCCESS');
      expect(execDoc?.timezone).toBe('Asia/Kolkata');

      // Expired lock recovery: insert stale lock owned by dead instance C
      await SchedulerLock.create({
        _id: 'EXPIRED_RESERVATIONS_SWEEP',
        ownerInstanceId: 'dead-instance-c',
        acquiredAt: new Date(Date.now() - 120_000),
        lockedUntil: new Date(Date.now() - 10_000),
      });

      const acquiredRecovered = await schedulerB.tryAcquireLock('EXPIRED_RESERVATIONS_SWEEP');
      expect(acquiredRecovered).toBe(true);
      await schedulerB.releaseLock('EXPIRED_RESERVATIONS_SWEEP');

      // Failing job triggers bounded retry and records redacted error
      let failAttempts = 0;
      const failingScheduler = new SchedulerCoordinator({
        instanceId: 'api-instance-fail',
        enabled: true,
        timezone: 'Asia/Kolkata',
        maxRetries: 1,
        reservationRunner: async () => {
          failAttempts += 1;
          throw new Error('Transient DB blip with token=secret_abc_123');
        },
      });

      const failOutcome = await failingScheduler.runJob('EXPIRED_RESERVATIONS_SWEEP');
      expect(failAttempts).toBe(2);
      expect(failOutcome.status).toBe('FAILED');
      expect(failOutcome.errorSummary).not.toContain('secret_abc_123');

      const failedExec = await SchedulerExecution.findById(failOutcome.executionId);
      expect(failedExec?.status).toBe('FAILED');
      expect(failedExec?.attemptCount).toBe(2);
      expect(failedExec?.errorSummary).not.toContain('secret_abc_123');

      // Disabled scheduler reports disabled status cleanly
      const disabledScheduler = new SchedulerCoordinator({ enabled: false });
      disabledScheduler.start();
      expect(disabledScheduler.getStatus().status).toBe('disabled');
      expect(disabledScheduler.getStatus().initialized).toBe(false);

      // Active scheduler graceful shutdown awaits running job
      let stopCompleted = false;
      let finishShutdownJob: () => void = () => {};
      const shutdownScheduler = new SchedulerCoordinator({
        instanceId: 'api-shutdown',
        enabled: true,
        overdueIntervalMs: 60_000,
        reservationIntervalMs: 60_000,
        overdueRunner: async () => {
          await new Promise<void>((resolve) => {
            finishShutdownJob = resolve;
          });
          return { overdueInstallmentsCount: 0 };
        },
      });
      shutdownScheduler.start();
      expect(shutdownScheduler.getStatus().status).toBe('running');

      const pendingJob = shutdownScheduler.runJob('OVERDUE_INSTALLMENTS_SWEEP');
      const stopPromise = shutdownScheduler.stop().then(() => {
        stopCompleted = true;
      });
      await new Promise((r) => setTimeout(r, 20));
      expect(stopCompleted).toBe(false);
      finishShutdownJob();
      await Promise.all([pendingJob, stopPromise]);
      expect(stopCompleted).toBe(true);
      expect(shutdownScheduler.getStatus().status).toBe('stopped');
    });
  });

  describe('HIGH-06: Production Email Provider & Password Reset Safety', () => {
    it('validates SMTP/SES/test provider env configurations strictly for production vs dev', () => {
      const baseProd = {
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://dms.dealership.example.com',
        MONGODB_URI: 'mongodb+srv://u:p@cluster.mongodb.net/autodesk',
        JWT_SECRET: 'prod_jwt_signing_key_with_high_entropy_32chars_min_alpha',
        REFRESH_TOKEN_SECRET: 'prod_refresh_signing_key_distinct_high_entropy_32chars',
        COOKIE_SECRET: 'prod_cookie_signing_secret_with_high_entropy_32chars',
        OWNER_BOOTSTRAP_SECRET: 'prod_owner_bootstrap_secret_distinct_32chars_min',
        TRUST_PROXY: '1',
        EMAIL_PROVIDER: 'smtp',
        EMAIL_FROM: 'AutoDesk <no-reply@dealership.example.com>',
        SMTP_HOST: 'smtp.sendgrid.net',
        SMTP_PORT: '587',
        SMTP_USER: 'apikey',
        SMTP_PASSWORD: 'smtp_prod_password_value',
      };

      expect(envSchema.safeParse(baseProd).success).toBe(true);
      expect(
        envSchema.safeParse({
          ...baseProd,
          EMAIL_PROVIDER: 'ses',
          AWS_SES_REGION: 'ap-south-1',
        }).success,
      ).toBe(true);

      // Missing SMTP credentials or using test provider in production must fail
      expect(envSchema.safeParse({ ...baseProd, EMAIL_PROVIDER: 'test' }).success).toBe(false);
      expect(envSchema.safeParse({ ...baseProd, SMTP_PASSWORD: '' }).success).toBe(false);
      expect(envSchema.safeParse({ ...baseProd, EMAIL_PROVIDER: 'invalid_provider' }).success).toBe(
        false,
      );

      const validation = validateEmailSettings({
        nodeEnv: 'production',
        provider: 'test',
        smtpPort: 587,
        smtpSecure: false,
        timeoutMs: 5000,
        maxRetries: 2,
        corsOrigin: 'https://autodesk.example.com',
      });
      expect(validation.valid).toBe(false);
    });

    it('handles provider timeouts, permanent rejections, transient retries, and zero token leakage in logs', async () => {
      const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const rawToken = 'reset_secret_token_987654321_very_sensitive';

      // 1. Transient error then recovery within bounded retries
      let attempts = 0;
      const flakyAdapter: EmailTransportProvider = {
        name: 'smtp',
        async send() {
          attempts += 1;
          if (attempts === 1) {
            const err = new Error('Connection reset temporarily') as Error & { code: string };
            err.code = 'ECONNRESET';
            throw err;
          }
          return { messageId: 'smtp-recovered-1' };
        },
      };

      const flakyClient = new EmailProviderClient(
        {
          nodeEnv: 'production',
          provider: 'smtp',
          from: 'noreply@example.com',
          smtpHost: 'smtp.example.com',
          smtpUser: 'user',
          smtpPassword: 'smtp_password_secret',
          maxRetries: 2,
          timeoutMs: 2000,
        },
        flakyAdapter,
      );
      const okRes = await flakyClient.sendPasswordResetEmail('user@example.com', rawToken, 'Amit');
      expect(okRes.sent).toBe(true);
      expect(okRes.attempts).toBe(2);
      expect(okRes.previewToken).toBeUndefined();

      // 2. Permanent 535 auth rejection must NOT retry repeatedly
      let permAttempts = 0;
      const rejectedAdapter: EmailTransportProvider = {
        name: 'smtp',
        async send() {
          permAttempts += 1;
          const err = new Error('535 Authentication credentials invalid') as Error & {
            code: string;
            responseCode: number;
          };
          err.code = 'EAUTH';
          err.responseCode = 535;
          throw err;
        },
      };

      const rejectedClient = new EmailProviderClient(
        {
          nodeEnv: 'production',
          provider: 'smtp',
          from: 'noreply@example.com',
          smtpHost: 'smtp.example.com',
          smtpUser: 'user',
          smtpPassword: 'wrong_password',
          maxRetries: 2,
          timeoutMs: 2000,
        },
        rejectedAdapter,
      );
      const rejectRes = await rejectedClient.sendPasswordResetEmail(
        'user@example.com',
        rawToken,
        'Amit',
      );
      expect(rejectRes.sent).toBe(false);
      expect(permAttempts).toBe(1);

      // 3. Hung provider times out at EMAIL_TIMEOUT_MS
      const slowAdapter: EmailTransportProvider = {
        name: 'smtp',
        async send() {
          await new Promise((r) => setTimeout(r, 400));
          return { messageId: 'late-msg' };
        },
      };
      const timedClient = new EmailProviderClient(
        {
          nodeEnv: 'production',
          provider: 'smtp',
          from: 'noreply@example.com',
          smtpHost: 'smtp.example.com',
          smtpUser: 'user',
          smtpPassword: 'pw',
          maxRetries: 0,
          timeoutMs: 50,
        },
        slowAdapter,
      );
      const timeoutRes = await timedClient.sendMail({
        to: 'user@example.com',
        subject: 'Timeout test',
        html: '<p>hi</p>',
        text: 'hi',
      });
      expect(timeoutRes.sent).toBe(false);

      // Verify raw reset token never appeared in any log call
      const allLoggedText = [
        ...consoleInfoSpy.mock.calls.flat(),
        ...consoleWarnSpy.mock.calls.flat(),
        ...consoleErrorSpy.mock.calls.flat(),
      ].join(' ');
      expect(allLoggedText).not.toContain(rawToken);
    });

    it('returns identical generic forgot-password response for existing vs nonexistent accounts and fails safely if email dispatch fails', async () => {
      const app = createApp();
      const user = await User.create({
        name: 'Reset User',
        email: 'reset.user@autodesk.in',
        phone: '9876543255',
        passwordHash: await PasswordService.hashPassword('Password123!'),
        role: 'STAFF',
        status: 'ACTIVE',
      });

      const existingRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: user.email });
      const missingRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'does.not.exist@autodesk.in' });

      expect(existingRes.status).toBe(200);
      expect(missingRes.status).toBe(200);
      expect(existingRes.body.data.message).toBe(missingRes.body.data.message);
      expect(EmailService.getMockOutbox()).toHaveLength(1);

      // If email delivery fails, must not claim email was sent and must remove unused token
      vi.spyOn(EmailService, 'sendPasswordResetEmail').mockResolvedValueOnce({
        sent: false,
        provider: 'smtp',
        attempts: 1,
        error: 'Provider unavailable',
      });

      const failRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: user.email });
      expect(failRes.status).toBe(503);
      expect(failRes.body.success).toBe(false);
      expect(await PasswordResetToken.countDocuments({ userId: user._id })).toBe(0);
    });
  });

  describe('MEDIUM-01: Database Startup Safety, Health Liveness/Readiness & Dealership Legal Guard', () => {
    it('aborts production startup before listening if initial DB connect or replica-set check fails', async () => {
      const listenMock = vi.fn<() => Promise<Server>>();

      await expect(
        startApplication({
          nodeEnv: 'production',
          port: 0,
          mongodbUri: 'mongodb+srv://user:super_secret_pw@cluster.mongodb.net/autodesk_prod',
          listenFn: listenMock,
          db: {
            connect: vi.fn(async () => {
              throw new Error(
                'Authentication failed against mongodb+srv://user:super_secret_pw@host',
              );
            }),
            disconnect: vi.fn(async () => {}),
            verifyReplicaSetSupport: vi.fn(async () => ({
              supported: true,
              topology: 'replica_set',
            })),
          },
          storage: {
            validateConfiguration: () => ({
              provider: 's3',
              valid: true,
              configured: true,
              errors: [],
              warnings: [],
            }),
            checkHealth: async () => ({
              status: 'ready',
              provider: 's3',
              bucket: 'priv',
              encryptionMode: 'AES256',
            }),
          },
          email: {
            validateConfiguration: () => ({
              provider: 'smtp',
              valid: true,
              configured: true,
              errors: [],
              warnings: [],
            }),
          },
          scheduler: {
            start: vi.fn(),
            stop: vi.fn(async () => {}),
            getStatus: () => ({
              enabled: true,
              initialized: true,
              status: 'running',
              timezone: 'Asia/Kolkata',
              instanceId: 'inst',
              activeJobs: [],
            }),
          },
        }),
      ).rejects.toThrow(/MongoDB connection failed/i);
      expect(listenMock).not.toHaveBeenCalled();

      // Standalone topology without replica set transactions also aborts production startup before listen
      const disconnectSpy = vi.fn(async () => {});
      await expect(
        startApplication({
          nodeEnv: 'production',
          port: 0,
          mongodbUri: 'mongodb://localhost:27017/autodesk',
          listenFn: listenMock,
          db: {
            connect: vi.fn(async () => {}),
            disconnect: disconnectSpy,
            verifyReplicaSetSupport: vi.fn(async () => ({
              supported: false,
              topology: 'standalone',
            })),
          },
          storage: {
            validateConfiguration: () => ({
              provider: 's3',
              valid: true,
              configured: true,
              errors: [],
              warnings: [],
            }),
            checkHealth: async () => ({
              status: 'ready',
              provider: 's3',
              bucket: 'priv',
              encryptionMode: 'AES256',
            }),
          },
          email: {
            validateConfiguration: () => ({
              provider: 'smtp',
              valid: true,
              configured: true,
              errors: [],
              warnings: [],
            }),
          },
          scheduler: {
            start: vi.fn(),
            stop: vi.fn(async () => {}),
            getStatus: () => ({
              enabled: true,
              initialized: true,
              status: 'running',
              timezone: 'Asia/Kolkata',
              instanceId: 'inst',
              activeJobs: [],
            }),
          },
        }),
      ).rejects.toThrow(/replica set/i);
      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(listenMock).not.toHaveBeenCalled();
    });

    it('gracefully shuts down scheduler, HTTP server, and database in order and separates /health/live from /health/ready', async () => {
      const order: string[] = [];
      const fakeServer = {
        close: vi.fn((cb: (err?: Error) => void) => {
          order.push('http.close');
          cb();
        }),
      } as unknown as Server;

      const appInstance = express();
      const running = await startApplication({
        nodeEnv: 'production',
        port: 5055,
        mongodbUri: 'mongodb://localhost:27017/autodesk',
        createAppFn: () => appInstance,
        listenFn: async () => fakeServer,
        db: {
          connect: vi.fn(async () => {
            order.push('db.connect');
          }),
          disconnect: vi.fn(async () => {
            order.push('db.disconnect');
          }),
          verifyReplicaSetSupport: vi.fn(async () => ({
            supported: true,
            topology: 'replica_set',
          })),
        },
        storage: {
          validateConfiguration: () => ({
            provider: 's3',
            valid: true,
            configured: true,
            errors: [],
            warnings: [],
          }),
          checkHealth: async () => ({
            status: 'ready',
            provider: 's3',
            bucket: 'priv',
            encryptionMode: 'AES256',
          }),
        },
        email: {
          validateConfiguration: () => ({
            provider: 'smtp',
            valid: true,
            configured: true,
            errors: [],
            warnings: [],
          }),
        },
        scheduler: {
          start: vi.fn(() => {
            order.push('scheduler.start');
          }),
          stop: vi.fn(async () => {
            order.push('scheduler.stop');
          }),
          getStatus: () => ({
            enabled: true,
            initialized: true,
            status: 'running',
            timezone: 'Asia/Kolkata',
            instanceId: 'inst-1',
            activeJobs: [],
          }),
        },
      });

      await running.shutdown('SIGTERM');
      expect(order).toEqual([
        'db.connect',
        'scheduler.start',
        'scheduler.stop',
        'http.close',
        'db.disconnect',
      ]);

      // Liveness stays 200 during DB outage while Readiness returns 503 with zero DB credentials leaked
      const app = createApp();
      vi.spyOn(dbConnection, 'getHealth').mockResolvedValueOnce({
        state: 'disconnected',
        readyStateCode: 0,
        error: 'Topology closed',
      });

      const liveRes = await request(app).get('/health/live');
      const readyRes = await request(app).get('/health/ready');

      expect(liveRes.status).toBe(200);
      expect(readyRes.status).toBe(503);
      expect(readyRes.body.data.ready).toBe(false);
      expect(JSON.stringify(readyRes.body)).not.toContain('mongodb://');
      expect(JSON.stringify(readyRes.body)).not.toContain(config.MONGODB_URI);
    });

    it('detects unconfigured placeholder dealership legal/GST values via isDealershipLegalConfigured()', () => {
      expect(TaxService.isDealershipLegalConfigured()).toBe(false);
      const originalGstin = config.DEALERSHIP_GSTIN;
      const originalLegal = config.DEALERSHIP_LEGAL_NAME;
      const originalAddr = config.DEALERSHIP_ADDRESS;

      config.DEALERSHIP_LEGAL_NAME = 'Real Sultanpur Motors Pvt Ltd';
      config.DEALERSHIP_ADDRESS = 'NH-330 Amhat Chauraha, Sultanpur, UP 228001';
      config.DEALERSHIP_GSTIN = '09AABCS1429B1Z1';
      expect(TaxService.isDealershipLegalConfigured()).toBe(true);

      config.DEALERSHIP_GSTIN = originalGstin;
      config.DEALERSHIP_LEGAL_NAME = originalLegal;
      config.DEALERSHIP_ADDRESS = originalAddr;
    });

    it('synchronizes VehicleInventory partial unique indexes without sparse/partialFilterExpression conflict', async () => {
      await expect(VehicleInventory.syncIndexes()).resolves.toBeDefined();
    });
  });
});
