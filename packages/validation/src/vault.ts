import { z } from 'zod';
import { objectIdSchema } from './common.js';

export const vaultDocumentCategorySchema = z.enum([
  'DEALERSHIP_LICENSE',
  'GST_CERTIFICATE',
  'INSURANCE_POLICY',
  'BANK_AGREEMENT',
  'KYC_RECORD',
  'VEHICLE_RECORD',
  'OTHER',
]);

export const vaultDocumentStatusSchema = z.enum([
  'UPLOADED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
]);

export const vaultDocumentSourceSchema = z.enum(['VAULT', 'CUSTOMER_KYC', 'VEHICLE_RECORD']);

const optionalObjectIdFromForm = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  objectIdSchema.optional(),
);

const optionalDateStringFromForm = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Invalid expiry date format' })
    .optional(),
);

const tagsFromForm = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === '') return [];
    if (Array.isArray(val)) {
      return val
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, 10);
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return [];
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            return parsed
              .map((item) => String(item).trim())
              .filter(Boolean)
              .slice(0, 10);
          }
        } catch {
          // Fall back to comma splitting
        }
      }
      return trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
    }
    return [];
  },
  z.array(z.string().max(40, 'Each tag must be at most 40 characters')).max(10).default([]),
);

const booleanFromForm = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    if (val.toLowerCase() === 'true') return true;
    if (val.toLowerCase() === 'false' || val.trim() === '') return false;
  }
  return false;
}, z.boolean().default(false));

export const vaultDocumentUploadBodySchema = z.object({
  category: vaultDocumentCategorySchema,
  subType: z.string().trim().max(60).optional(),
  customerId: optionalObjectIdFromForm,
  vehicleInventoryId: optionalObjectIdFromForm,
  saleId: optionalObjectIdFromForm,
  expiresAt: optionalDateStringFromForm,
  tags: tagsFromForm,
  notes: z.string().trim().max(500).optional(),
  allowDuplicate: booleanFromForm,
});

export const vaultDocumentReviewSchema = z
  .object({
    status: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED']),
    remarks: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'REJECTED' && (!data.remarks || data.remarks.length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message:
          'A clear rejection reason (at least 3 characters) is required when rejecting a document',
      });
    }
  });

export const vaultDocumentArchiveSchema = z.object({
  reason: z.string().trim().max(300).optional(),
  source: vaultDocumentSourceSchema.optional(),
});

export const vaultDocumentSourceQuerySchema = z.object({
  source: vaultDocumentSourceSchema.optional(),
});

export const vaultDocumentIdParamSchema = z.object({
  id: objectIdSchema,
});

export const vaultDocumentQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().max(100).optional(),
  category: vaultDocumentCategorySchema.optional(),
  status: vaultDocumentStatusSchema.optional(),
  source: vaultDocumentSourceSchema.optional(),
  customerId: optionalObjectIdFromForm,
  vehicleInventoryId: optionalObjectIdFromForm,
  saleId: optionalObjectIdFromForm,
  fromDate: optionalDateStringFromForm,
  toDate: optionalDateStringFromForm,
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  archivedFilter: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).default('ACTIVE'),
  sortBy: z.enum(['uploadedAt', 'originalFileName', 'fileSize', 'expiresAt']).default('uploadedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type VaultDocumentUploadBody = z.infer<typeof vaultDocumentUploadBodySchema>;
export type VaultDocumentReviewInput = z.infer<typeof vaultDocumentReviewSchema>;
export type VaultDocumentArchiveInput = z.infer<typeof vaultDocumentArchiveSchema>;
export type VaultDocumentQuery = z.infer<typeof vaultDocumentQuerySchema>;
