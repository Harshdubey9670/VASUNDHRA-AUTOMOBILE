import { describe, it, expect } from 'vitest';
import {
  taxRuleCreateSchema,
  saleCreateSchema,
  saleCancelSchema,
  saleReserveSchema,
  saleConfirmSchema,
} from '@autodesk/validation';
import { hasPermission } from '@autodesk/shared-types';

describe('Module 04 Frontend Client & Validation Tests', () => {
  describe('Tax Rule Validation Schema', () => {
    it('should accept valid tax rule configuration for electric vehicle', () => {
      const input = {
        ruleName: 'EV Standard 5% GST',
        vehicleType: 'E_RICKSHAW',
        fuelType: 'ELECTRIC',
        hsnCode: '8703',
        taxRate: 5,
        pricingMode: 'TAX_EXCLUSIVE',
        description: 'GST rate for battery-operated electric rickshaws',
      };
      const parsed = taxRuleCreateSchema.safeParse(input);
      expect(parsed.success).toBe(true);
    });

    it('should reject tax rate exceeding 100% or below 0%', () => {
      expect(
        taxRuleCreateSchema.safeParse({
          ruleName: 'Invalid High Tax',
          vehicleType: 'ALL',
          fuelType: 'ALL',
          hsnCode: '8703',
          taxRate: 105,
          pricingMode: 'TAX_EXCLUSIVE',
        }).success,
      ).toBe(false);

      expect(
        taxRuleCreateSchema.safeParse({
          ruleName: 'Invalid Negative Tax',
          vehicleType: 'ALL',
          fuelType: 'ALL',
          hsnCode: '8703',
          taxRate: -5,
          pricingMode: 'TAX_EXCLUSIVE',
        }).success,
      ).toBe(false);
    });
  });

  describe('Sale Creation Validation Schema', () => {
    it('should validate full payment sale with valid parameters', () => {
      const input = {
        customerId: '65f1a2b3c4d5e6f7a8b9c0d1',
        vehicleInventoryId: '65f1a2b3c4d5e6f7a8b9c0d2',
        saleType: 'FULL_PAYMENT',
        pricingMode: 'TAX_EXCLUSIVE',
        vehiclePrice: 175000,
        discountAmount: 5000,
        taxRuleId: '65f1a2b3c4d5e6f7a8b9c0d3',
        paymentPlan: 'FULL_PAYMENT',
        downPaymentAmount: 170000,
        paymentMode: 'BANK_TRANSFER',
        notes: 'Full payment sale in Sultanpur branch',
      };

      const parsed = saleCreateSchema.safeParse(input);
      expect(parsed.success).toBe(true);
    });

    it('should reject sale when discount amount exceeds vehicle base price', () => {
      const input = {
        customerId: '65f1a2b3c4d5e6f7a8b9c0d1',
        vehicleInventoryId: '65f1a2b3c4d5e6f7a8b9c0d2',
        saleType: 'FULL_PAYMENT',
        pricingMode: 'TAX_EXCLUSIVE',
        vehiclePrice: 150000,
        discountAmount: 160000, // Exceeds vehiclePrice!
        taxRuleId: '65f1a2b3c4d5e6f7a8b9c0d3',
        paymentPlan: 'FULL_PAYMENT',
        downPaymentAmount: 0,
        paymentMode: 'CASH',
      };

      const parsed = saleCreateSchema.safeParse(input);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(
          parsed.error.errors.some((e) => e.message.includes('Discount amount cannot exceed')),
        ).toBe(true);
      }
    });

    it('should reject INSTALLMENT sale if paymentPlan is not DOWN_PAYMENT_INSTALLMENT', () => {
      const input = {
        customerId: '65f1a2b3c4d5e6f7a8b9c0d1',
        vehicleInventoryId: '65f1a2b3c4d5e6f7a8b9c0d2',
        saleType: 'INSTALLMENT',
        pricingMode: 'TAX_EXCLUSIVE',
        vehiclePrice: 180000,
        discountAmount: 5000,
        taxRuleId: '65f1a2b3c4d5e6f7a8b9c0d3',
        paymentPlan: 'FULL_PAYMENT', // Invalid for INSTALLMENT!
        downPaymentAmount: 50000,
        paymentMode: 'UPI',
      };

      const parsed = saleCreateSchema.safeParse(input);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(
          parsed.error.errors.some((e) =>
            e.message.includes('Installment sales must use DOWN_PAYMENT_INSTALLMENT'),
          ),
        ).toBe(true);
      }
    });

    it('should accept valid INSTALLMENT sale with DOWN_PAYMENT_INSTALLMENT and proposedInstallment', () => {
      const input = {
        customerId: '65f1a2b3c4d5e6f7a8b9c0d1',
        vehicleInventoryId: '65f1a2b3c4d5e6f7a8b9c0d2',
        saleType: 'INSTALLMENT',
        pricingMode: 'TAX_EXCLUSIVE',
        vehiclePrice: 180000,
        discountAmount: 5000,
        taxRuleId: '65f1a2b3c4d5e6f7a8b9c0d3',
        paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
        downPaymentAmount: 50000,
        paymentMode: 'UPI',
        proposedInstallment: {
          proposedInstallmentCount: 12,
          proposedInstallmentAmount: 11890,
          proposedFrequency: 'MONTHLY',
          financedAmount: 133750,
          interestRateAnnualPercent: 12,
          installmentPlanNotes: 'Direct dealership finance plan for Sultanpur customer',
        },
      };

      const parsed = saleCreateSchema.safeParse(input);
      expect(parsed.success).toBe(true);
    });
  });

  describe('Sale Action Schemas (Reserve, Confirm, Cancel)', () => {
    it('should validate reservation schema with default or custom hours within 720h limit', () => {
      expect(saleReserveSchema.safeParse({}).success).toBe(true);
      expect(saleReserveSchema.safeParse({ reservationHours: 48 }).success).toBe(true);
      expect(saleReserveSchema.safeParse({ reservationHours: 1000 }).success).toBe(false); // Exceeds 720h
    });

    it('should validate confirmation schema with payment mode and reference', () => {
      expect(
        saleConfirmSchema.safeParse({
          paymentMode: 'CASH',
          paymentReference: 'RCPT-2026-001',
          notes: 'Vehicle delivered to customer with 2 keys',
        }).success,
      ).toBe(true);
    });

    it('should require minimum 5 characters reason for cancellation', () => {
      expect(
        saleCancelSchema.safeParse({
          cancellationReason: 'Customer changed mind and bought elsewhere',
        }).success,
      ).toBe(true);
      expect(saleCancelSchema.safeParse({ cancellationReason: 'no' }).success).toBe(false);
      expect(saleCancelSchema.safeParse({}).success).toBe(false);
    });
  });

  describe('RBAC Permission Matrix for Module 04', () => {
    it('should grant ADMIN full access including cancellation, discount override, and tax rule management', () => {
      expect(hasPermission('ADMIN', 'sales:read')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:create')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:reserve')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:confirm')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:cancel')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:reports')).toBe(true);
      expect(hasPermission('ADMIN', 'sales:discount:override')).toBe(true);
      expect(hasPermission('ADMIN', 'tax-rules:read')).toBe(true);
      expect(hasPermission('ADMIN', 'tax-rules:manage')).toBe(true);
      expect(hasPermission('ADMIN', 'invoices:download')).toBe(true);
    });

    it('should grant MANAGER sale creation, reservation, and confirmation, but restrict cancellation and tax rule management', () => {
      expect(hasPermission('MANAGER', 'sales:read')).toBe(true);
      expect(hasPermission('MANAGER', 'sales:create')).toBe(true);
      expect(hasPermission('MANAGER', 'sales:reserve')).toBe(true);
      expect(hasPermission('MANAGER', 'sales:confirm')).toBe(true);
      expect(hasPermission('MANAGER', 'sales:reports')).toBe(true);
      expect(hasPermission('MANAGER', 'invoices:download')).toBe(true);

      // Restricted from manager
      expect(hasPermission('MANAGER', 'sales:cancel')).toBe(false);
      expect(hasPermission('MANAGER', 'sales:discount:override')).toBe(false);
      expect(hasPermission('MANAGER', 'tax-rules:manage')).toBe(false);
    });

    it('should grant STAFF draft sale creation and invoice downloads, but restrict confirmation, reservation, cancellation, reports, and tax rules', () => {
      expect(hasPermission('STAFF', 'sales:read')).toBe(true);
      expect(hasPermission('STAFF', 'sales:create')).toBe(true);
      expect(hasPermission('STAFF', 'tax-rules:read')).toBe(true);
      expect(hasPermission('STAFF', 'invoices:download')).toBe(true);

      // Restricted from staff
      expect(hasPermission('STAFF', 'sales:reserve')).toBe(false);
      expect(hasPermission('STAFF', 'sales:confirm')).toBe(false);
      expect(hasPermission('STAFF', 'sales:cancel')).toBe(false);
      expect(hasPermission('STAFF', 'sales:reports')).toBe(false);
      expect(hasPermission('STAFF', 'sales:discount:override')).toBe(false);
      expect(hasPermission('STAFF', 'tax-rules:manage')).toBe(false);
    });
  });
});
