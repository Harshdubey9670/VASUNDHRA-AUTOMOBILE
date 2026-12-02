import { describe, it, expect } from 'vitest';
import {
  financingPlanCreateSchema,
  financingPlanRestructureSchema,
  paymentCreateSchema,
  paymentReverseSchema,
  installmentWaiveSchema,
} from '@autodesk/validation';
import { hasPermission } from '@autodesk/shared-types';

describe('Module 05 Frontend Client, Financing Validation & RBAC Tests', () => {
  describe('Financing Plan Validation Schemas', () => {
    it('should accept valid zero-interest monthly financing plan', () => {
      const parsed = financingPlanCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        downPaymentAmount: 25000,
        interestMethod: 'ZERO_INTEREST',
        interestRateAnnualPercent: 0,
        installmentCount: 12,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2026-05-01',
        notes: 'Standard 12-month 0% EMI',
      });
      expect(parsed.success).toBe(true);
    });

    it('should require interestRateAnnualPercent > 0 when interestMethod is FLAT_RATE or REDUCING_BALANCE', () => {
      const flatZero = financingPlanCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        downPaymentAmount: 0,
        interestMethod: 'FLAT_RATE',
        interestRateAnnualPercent: 0,
        installmentCount: 12,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2026-05-01',
      });
      expect(flatZero.success).toBe(false);

      const reducingValid = financingPlanCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        downPaymentAmount: 10000,
        interestMethod: 'REDUCING_BALANCE',
        interestRateAnnualPercent: 12,
        installmentCount: 24,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2026-05-01',
      });
      expect(reducingValid.success).toBe(true);
    });

    it('should require meaningful reason when restructuring a plan', () => {
      expect(
        financingPlanRestructureSchema.safeParse({
          newInstallmentCount: 18,
          restructureReason: 'ok',
        }).success,
      ).toBe(false);

      expect(
        financingPlanRestructureSchema.safeParse({
          newInstallmentCount: 18,
          restructureReason: 'Customer requested lower monthly EMI due to seasonal earnings',
        }).success,
      ).toBe(true);
    });
  });

  describe('Payment Collection, Reversal & Waiver Validation', () => {
    it('should accept valid CASH payment without transaction reference', () => {
      const parsed = paymentCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        paymentAmount: 12000,
        paymentMethod: 'CASH',
        paymentPurpose: 'INSTALLMENT',
        idempotencyKey: 'PAY-12345',
      });
      expect(parsed.success).toBe(true);
    });

    it('should require transactionReference for UPI and BANK_TRANSFER payments', () => {
      const upiMissingRef = paymentCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        paymentAmount: 12000,
        paymentMethod: 'UPI',
        paymentPurpose: 'INSTALLMENT',
      });
      expect(upiMissingRef.success).toBe(false);

      const bankWithRef = paymentCreateSchema.safeParse({
        saleId: '65f1a2b3c4d5e6f7a8b9c0d1',
        paymentAmount: 12000,
        paymentMethod: 'BANK_TRANSFER',
        paymentPurpose: 'INSTALLMENT',
        transactionReference: 'UTR9988776655',
      });
      expect(bankWithRef.success).toBe(true);
    });

    it('should enforce minimum 5 characters on payment reversal and installment waiver reasons', () => {
      expect(paymentReverseSchema.safeParse({ reversalReason: 'bad' }).success).toBe(false);
      expect(
        paymentReverseSchema.safeParse({ reversalReason: 'Cheque bounced by clearing house' })
          .success,
      ).toBe(true);

      expect(installmentWaiveSchema.safeParse({ waiverReason: 'no' }).success).toBe(false);
      expect(
        installmentWaiveSchema.safeParse({ waiverReason: 'Owner approved goodwill waiver' })
          .success,
      ).toBe(true);
    });
  });

  describe('Module 05 RBAC Permissions Matrix', () => {
    it('should grant ADMIN full Module 05 control including reversal, restructure, and waiver', () => {
      expect(hasPermission('ADMIN', 'financing:create')).toBe(true);
      expect(hasPermission('ADMIN', 'financing:restructure')).toBe(true);
      expect(hasPermission('ADMIN', 'installments:waive')).toBe(true);
      expect(hasPermission('ADMIN', 'payments:collect')).toBe(true);
      expect(hasPermission('ADMIN', 'payments:reverse')).toBe(true);
    });

    it('should grant MANAGER plan creation, activation, payment collection, and reporting, but not reversals or waivers', () => {
      expect(hasPermission('MANAGER', 'financing:create')).toBe(true);
      expect(hasPermission('MANAGER', 'financing:activate')).toBe(true);
      expect(hasPermission('MANAGER', 'payments:collect')).toBe(true);
      expect(hasPermission('MANAGER', 'finance:reports')).toBe(true);
      expect(hasPermission('MANAGER', 'payments:reverse')).toBe(false);
      expect(hasPermission('MANAGER', 'installments:waive')).toBe(false);
    });

    it('should grant STAFF read access, payment collection, and receipt downloads, while restricting plan management', () => {
      expect(hasPermission('STAFF', 'financing:read')).toBe(true);
      expect(hasPermission('STAFF', 'installments:read')).toBe(true);
      expect(hasPermission('STAFF', 'payments:collect')).toBe(true);
      expect(hasPermission('STAFF', 'payments:receipt:download')).toBe(true);
      expect(hasPermission('STAFF', 'financing:create')).toBe(false);
      expect(hasPermission('STAFF', 'financing:restructure')).toBe(false);
      expect(hasPermission('STAFF', 'payments:reverse')).toBe(false);
    });
  });
});
