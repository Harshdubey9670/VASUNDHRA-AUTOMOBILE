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

export type SecurityAuditQueryInput = z.infer<typeof securityAuditQuerySchema>;
export type SecurityAuditSummaryQueryInput = z.infer<typeof securityAuditSummaryQuerySchema>;
export type SecurityAuditExportQueryInput = z.infer<typeof securityAuditExportQuerySchema>;
