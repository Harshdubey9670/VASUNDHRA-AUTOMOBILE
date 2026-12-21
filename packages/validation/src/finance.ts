import { z } from 'zod';
import { objectIdSchema } from './common.js';
import { vehicleTypeEnum, saleStatusEnum, paymentStatusEnum } from './sales.js';

const reportKycStatusEnum = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'VERIFIED', 'REJECTED']);
const reportCustomerTypeEnum = z.enum(['INDIVIDUAL', 'BUSINESS']);

export const interestMethodEnum = z.enum(['ZERO_INTEREST', 'FLAT_RATE', 'REDUCING_BALANCE']);
export const installmentFrequencyEnum = z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']);
export const planStatusEnum = z.enum([
  'DRAFT',
  'ACTIVE',
  'COMPLETED',
  'OVERDUE',
  'CANCELLED',
  'DEFAULTED',
]);
export const installmentStatusEnum = z.enum([
  'UPCOMING',
  'DUE',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'WAIVED',
]);
export const paymentMethodEnum = z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']);
export const paymentTransactionStatusEnum = z.enum(['COMPLETED', 'PENDING', 'FAILED', 'REVERSED']);
export const paymentPurposeEnum = z.enum([
  'DOWN_PAYMENT',
  'INSTALLMENT',
  'PARTIAL_PAYMENT',
  'FULL_SETTLEMENT',
  'OTHER',
]);

export const financingPlanCreateSchema = z
  .object({
    saleId: objectIdSchema,
    downPaymentAmount: z.number().min(0, 'Down payment cannot be negative').default(0),
    interestMethod: interestMethodEnum.default('ZERO_INTEREST'),
    interestRateAnnualPercent: z
      .number()
      .min(0, 'Interest rate cannot be negative')
      .max(100, 'Interest rate cannot exceed 100%')
      .default(0),
    installmentCount: z
      .number()
      .int('Installment count must be a whole number')
      .min(1, 'Minimum 1 installment required')
      .max(120, 'Maximum 120 installments allowed'),
    installmentFrequency: installmentFrequencyEnum.default('MONTHLY'),
    firstDueDate: z.string().min(1, 'First due date is required'),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => {
      if (data.interestMethod !== 'ZERO_INTEREST' && data.interestRateAnnualPercent === 0) {
        return false;
      }
      return true;
    },
    {
      message: 'Interest rate must be greater than 0% when using interest-bearing financing',
      path: ['interestRateAnnualPercent'],
    },
  );

export type FinancingPlanCreateInput = z.infer<typeof financingPlanCreateSchema>;

export const financingPlanRestructureSchema = z.object({
  newInstallmentCount: z
    .number()
    .int()
    .min(1, 'Minimum 1 installment')
    .max(120, 'Maximum 120 installments')
    .optional(),
  newInterestRateAnnualPercent: z.number().min(0).max(100).optional(),
  newInterestMethod: interestMethodEnum.optional(),
  newInstallmentFrequency: installmentFrequencyEnum.optional(),
  newFirstDueDate: z.string().optional(),
  restructureReason: z
    .string()
    .trim()
    .min(5, 'Restructure reason must be at least 5 characters')
    .max(500),
});

export type FinancingPlanRestructureInput = z.infer<typeof financingPlanRestructureSchema>;

export const paymentCreateSchema = z
  .object({
    saleId: objectIdSchema,
    installmentPlanId: objectIdSchema.optional(),
    customerId: objectIdSchema.optional(),
    paymentAmount: z.number().positive('Payment amount must be greater than 0'),
    paymentDate: z.string().optional(),
    paymentMethod: paymentMethodEnum,
    transactionReference: z.string().trim().max(100).optional(),
    paymentPurpose: paymentPurposeEnum.default('INSTALLMENT'),
    targetInstallmentIds: z.array(objectIdSchema).optional(),
    idempotencyKey: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => {
      if (
        (data.paymentMethod === 'UPI' || data.paymentMethod === 'BANK_TRANSFER') &&
        !data.transactionReference
      ) {
        return false;
      }
      return true;
    },
    {
      message: 'Transaction reference is required for UPI and Bank Transfer payments',
      path: ['transactionReference'],
    },
  );

export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export const paymentReverseSchema = z.object({
  reversalReason: z
    .string()
    .trim()
    .min(5, 'Reversal reason must be at least 5 characters')
    .max(500),
});

export type PaymentReverseInput = z.infer<typeof paymentReverseSchema>;

export const installmentWaiveSchema = z.object({
  waiverReason: z.string().trim().min(5, 'Waiver reason must be at least 5 characters').max(500),
});

export type InstallmentWaiveInput = z.infer<typeof installmentWaiveSchema>;

export const financingPlanQuerySchema = z.object({
  search: z.string().trim().optional(),
  customerId: objectIdSchema.optional(),
  saleId: objectIdSchema.optional(),
  planStatus: planStatusEnum.optional(),
  installmentFrequency: installmentFrequencyEnum.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z
    .enum(['createdAt', 'planCode', 'principalAmount', 'outstandingAmount'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type FinancingPlanQueryInput = z.infer<typeof financingPlanQuerySchema>;

export const installmentQuerySchema = z.object({
  installmentPlanId: objectIdSchema.optional(),
  saleId: objectIdSchema.optional(),
  customerId: objectIdSchema.optional(),
  installmentStatus: installmentStatusEnum.optional(),
  overdueOnly: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .or(z.boolean())
    .optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

export type InstallmentQueryInput = z.infer<typeof installmentQuerySchema>;

export const paymentQuerySchema = z.object({
  search: z.string().trim().optional(),
  customerId: objectIdSchema.optional(),
  saleId: objectIdSchema.optional(),
  installmentPlanId: objectIdSchema.optional(),
  paymentMethod: paymentMethodEnum.optional(),
  paymentStatus: paymentTransactionStatusEnum.optional(),
  paymentPurpose: paymentPurposeEnum.optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z
    .enum(['createdAt', 'paymentDate', 'paymentAmount', 'receiptNumber'])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type PaymentQueryInput = z.infer<typeof paymentQuerySchema>;

// Maintain backward-compatibility for paymentRecordSchema
export const paymentRecordSchema = z.object({
  saleId: objectIdSchema,
  customerId: objectIdSchema,
  amount: z.number().positive('Amount must be positive'),
  paymentMode: paymentMethodEnum,
  transactionReference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});
export type PaymentRecordInput = z.infer<typeof paymentRecordSchema>;

export const reportAccountStatusEnum = z.enum([
  'ALL',
  'OVERDUE',
  'ACTIVE_EMI',
  'UNPAID_BALANCE',
  'FULLY_PAID',
]);

export const reportQuerySchema = z.object({
  search: z.string().trim().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  vehicleType: vehicleTypeEnum.optional(),
  saleStatus: saleStatusEnum.optional(),
  paymentStatus: paymentStatusEnum.optional(),
  paymentMethod: paymentMethodEnum.optional(),
  paymentTransactionStatus: paymentTransactionStatusEnum.optional(),
  paymentPurpose: paymentPurposeEnum.optional(),
  accountStatus: reportAccountStatusEnum.optional(),
  kycStatus: reportKycStatusEnum.optional(),
  customerType: reportCustomerTypeEnum.optional(),
  limit: z.coerce.number().int().positive().max(2000).default(500),
});

export type ReportQueryInput = z.infer<typeof reportQuerySchema>;
