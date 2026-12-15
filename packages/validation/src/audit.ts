import { z } from 'zod';
import { objectIdSchema } from './common.js';

export const auditResultStatusSchema = z.enum(['SUCCESS', 'FAILURE']);

const optionalTrimmedString = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().trim().max(100).optional(),
);

const optionalDateString = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Invalid date format' })
    .optional(),
);

export const securityAuditQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  action: optionalTrimmedString,
  performedByUserId: optionalTrimmedString,
  targetEntity: optionalTrimmedString,
  targetEntityId: optionalTrimmedString,
  startDate: optionalDateString,
  endDate: optionalDateString,
  status: auditResultStatusSchema.optional(),
  search: optionalTrimmedString,
  sortBy: z.enum(['timestamp', 'action', 'targetEntity', 'status']).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const securityAuditSummaryQuerySchema = z.object({
  startDate: optionalDateString,
  endDate: optionalDateString,
});

export const securityAuditExportQuerySchema = securityAuditQuerySchema.extend({
  limit: z.coerce.number().int().positive().max(2000).default(1000),
});

export const securityAuditIdParamSchema = z.object({
  id: objectIdSchema,
});

export const financialAuditEntityTypeSchema = z.enum([
  'PAYMENT',
  'INSTALLMENT_PLAN',
  'INSTALLMENT',
  'SALE',
  'ADJUSTMENT',
]);

const optionalObjectIdQuery = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  objectIdSchema.optional(),
);

const financialAuditBaseQueryObject = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  action: optionalTrimmedString,
  entityType: financialAuditEntityTypeSchema.optional(),
  saleId: optionalObjectIdQuery,
  customerId: optionalObjectIdQuery,
  paymentId: optionalObjectIdQuery,
  installmentId: optionalObjectIdQuery,
  installmentPlanId: optionalObjectIdQuery,
  performedBy: optionalObjectIdQuery,
  startDate: optionalDateString,
  endDate: optionalDateString,
  search: optionalTrimmedString,
  sortBy: z.enum(['timestamp', 'action', 'entityType']).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

function validateDateRange(
  data: { startDate?: string; endDate?: string },
  ctx: z.RefinementCtx,
): void {
  if (data.startDate && data.endDate) {
    const start = Date.parse(data.startDate);
    const end = Date.parse(data.endDate);
    if (start > end) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'End date must be on or after start date',
      });
    }
    const maxRangeDays = 366 * 24 * 60 * 60 * 1000;
    if (end - start > maxRangeDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Date range cannot exceed 366 days',
      });
    }
  }
}

export const financialAuditQuerySchema =
  financialAuditBaseQueryObject.superRefine(validateDateRange);

export const financialAuditDashboardQuerySchema = z
  .object({
    startDate: optionalDateString,
    endDate: optionalDateString,
  })
  .superRefine(validateDateRange);

export const financialAuditExportQuerySchema = financialAuditBaseQueryObject
  .extend({
    limit: z.coerce.number().int().positive().max(2000).default(1000),
  })
  .superRefine(validateDateRange);

export const financialAuditIdParamSchema = z.object({
  id: objectIdSchema,
});

export type SecurityAuditQueryInput = z.infer<typeof securityAuditQuerySchema>;
export type SecurityAuditSummaryQueryInput = z.infer<typeof securityAuditSummaryQuerySchema>;
export type SecurityAuditExportQueryInput = z.infer<typeof securityAuditExportQuerySchema>;
export type FinancialAuditQueryInput = z.infer<typeof financialAuditQuerySchema>;
export type FinancialAuditDashboardQueryInput = z.infer<typeof financialAuditDashboardQuerySchema>;
export type FinancialAuditExportQueryInput = z.infer<typeof financialAuditExportQuerySchema>;
