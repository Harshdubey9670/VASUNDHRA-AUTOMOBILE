import { z } from 'zod';
import { objectIdSchema } from './common.js';

export const vehicleTypeEnum = z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']);
export const fuelTypeEnum = z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG']);
export const saleTypeEnum = z.enum(['FULL_PAYMENT', 'INSTALLMENT']);
export const saleStatusEnum = z.enum(['DRAFT', 'RESERVED', 'CONFIRMED', 'CANCELLED']);
export const paymentPlanEnum = z.enum(['FULL_PAYMENT', 'DOWN_PAYMENT_INSTALLMENT']);
export const paymentStatusEnum = z.enum(['UNPAID', 'PARTIALLY_PAID', 'PAID']);
export const paymentModeEnum = z.enum([
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CHEQUE',
  'OTHER',
  'NOT_RECORDED',
]);
export const pricingModeEnum = z.enum(['TAX_EXCLUSIVE', 'TAX_INCLUSIVE']);

export const taxRuleCreateSchema = z.object({
  ruleName: z.string().trim().min(2, 'Rule name must be at least 2 characters').max(100),
  vehicleType: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW', 'ALL']),
  fuelType: z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG', 'ALL']),
  hsnCode: z.string().trim().min(2, 'HSN code must be at least 2 characters').max(10),
  taxRate: z.number().min(0, 'Tax rate cannot be negative').max(100, 'Tax rate cannot exceed 100%'),
  cgstRate: z.number().min(0).max(50).optional(),
  sgstRate: z.number().min(0).max(50).optional(),
  igstRate: z.number().min(0).max(100).optional(),
  pricingMode: pricingModeEnum.default('TAX_EXCLUSIVE'),
  isInterStateDefault: z.boolean().default(false),
  description: z.string().trim().max(500).optional(),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

export type TaxRuleCreateInput = z.infer<typeof taxRuleCreateSchema>;

export const taxRuleUpdateSchema = taxRuleCreateSchema.partial();
export type TaxRuleUpdateInput = z.infer<typeof taxRuleUpdateSchema>;

export const proposedInstallmentSchema = z.object({
  proposedInstallmentCount: z.number().int().min(1, 'Count must be at least 1').max(120).optional(),
  proposedInstallmentAmount: z.number().positive('Installment amount must be positive').optional(),
  proposedFirstDueDate: z.string().optional(),
  proposedFrequency: z.enum(['MONTHLY', 'WEEKLY']).default('MONTHLY').optional(),
  financedAmount: z.number().min(0).optional(),
  interestRateAnnualPercent: z.number().min(0).max(100).optional(),
  installmentPlanNotes: z.string().trim().max(500).optional(),
});

export const saleCreateSchema = z
  .object({
    customerId: objectIdSchema,
    vehicleInventoryId: objectIdSchema,
    saleType: saleTypeEnum,
    invoiceDate: z.string().optional(),
    deliveryDate: z.string().optional(),
    vehiclePrice: z.number().positive('Vehicle price must be greater than 0'),
    discountAmount: z.number().min(0, 'Discount cannot be negative').default(0),
    additionalCharges: z.number().min(0, 'Additional charges cannot be negative').default(0),
    taxRuleId: objectIdSchema.optional(),
    isInterState: z.boolean().default(false),
    pricingMode: pricingModeEnum.default('TAX_EXCLUSIVE'),
    paymentPlan: paymentPlanEnum,
    downPaymentAmount: z.number().min(0, 'Down payment cannot be negative').default(0),
    amountPaidAtSale: z.number().min(0, 'Amount paid at sale cannot be negative').default(0),
    paymentMode: paymentModeEnum.default('NOT_RECORDED'),
    paymentReference: z.string().trim().max(100).optional(),
    proposedInstallment: proposedInstallmentSchema.optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((data) => data.discountAmount <= data.vehiclePrice, {
    message: 'Discount amount cannot exceed the vehicle base price',
    path: ['discountAmount'],
  })
  .refine(
    (data) => {
      if (data.saleType === 'INSTALLMENT') {
        return data.paymentPlan === 'DOWN_PAYMENT_INSTALLMENT';
      }
      return true;
    },
    {
      message: 'Installment sales must use DOWN_PAYMENT_INSTALLMENT payment plan',
      path: ['paymentPlan'],
    },
  );

export type SaleCreateInput = z.infer<typeof saleCreateSchema>;

export const saleUpdateSchema = z.object({
  vehiclePrice: z.number().positive('Vehicle price must be greater than 0').optional(),
  discountAmount: z.number().min(0, 'Discount cannot be negative').optional(),
  additionalCharges: z.number().min(0, 'Additional charges cannot be negative').optional(),
  taxRuleId: objectIdSchema.optional(),
  isInterState: z.boolean().optional(),
  pricingMode: pricingModeEnum.optional(),
  paymentPlan: paymentPlanEnum.optional(),
  downPaymentAmount: z.number().min(0, 'Down payment cannot be negative').optional(),
  amountPaidAtSale: z.number().min(0, 'Amount paid at sale cannot be negative').optional(),
  paymentMode: paymentModeEnum.optional(),
  paymentReference: z.string().trim().max(100).optional(),
  proposedInstallment: proposedInstallmentSchema.optional(),
  deliveryDate: z.string().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export type SaleUpdateInput = z.infer<typeof saleUpdateSchema>;

export const saleReserveSchema = z.object({
  reservationHours: z.number().int().min(1).max(720).default(48),
  notes: z.string().trim().max(500).optional(),
});

export type SaleReserveInput = z.infer<typeof saleReserveSchema>;

export const saleConfirmSchema = z.object({
  amountPaidAtSale: z.number().min(0).optional(),
  paymentMode: paymentModeEnum.optional(),
  paymentReference: z.string().trim().max(100).optional(),
  deliveryDate: z.string().optional(),
  notes: z.string().trim().max(500).optional(),
});

export type SaleConfirmInput = z.infer<typeof saleConfirmSchema>;

export const saleCancelSchema = z.object({
  cancellationReason: z
    .string()
    .trim()
    .min(5, 'Cancellation reason is required (minimum 5 characters)')
    .max(500, 'Cancellation reason cannot exceed 500 characters'),
});

export type SaleCancelInput = z.infer<typeof saleCancelSchema>;

export const saleQuerySchema = z.object({
  search: z.string().trim().optional(),
  vehicleType: vehicleTypeEnum.optional(),
  saleType: saleTypeEnum.optional(),
  saleStatus: saleStatusEnum.optional(),
  paymentStatus: paymentStatusEnum.optional(),
  customerId: objectIdSchema.optional(),
  vehicleInventoryId: objectIdSchema.optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(['createdAt', 'invoiceDate', 'grandTotal', 'saleCode']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type SaleQueryInput = z.infer<typeof saleQuerySchema>;

export const taxCalculationQuerySchema = z.object({
  basePrice: z.coerce.number().positive('Base price must be greater than 0'),
  discountAmount: z.coerce.number().min(0).default(0),
  additionalCharges: z.coerce.number().min(0).default(0),
  taxRuleId: objectIdSchema.optional(),
  vehicleType: vehicleTypeEnum.optional(),
  fuelType: fuelTypeEnum.optional(),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  isInterState: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .or(z.boolean())
    .default(false),
  pricingMode: pricingModeEnum.default('TAX_EXCLUSIVE'),
});

export type TaxCalculationQueryInput = z.infer<typeof taxCalculationQuerySchema>;
