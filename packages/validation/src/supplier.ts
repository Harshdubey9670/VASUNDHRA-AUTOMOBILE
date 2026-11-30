import { z } from 'zod';
import { indianPhoneSchema, indianPincodeSchema, gstinSchema } from './common.js';

export const supplierCreateSchema = z.object({
  supplierType: z.enum(['DISTRIBUTOR', 'MANUFACTURER', 'DEALER', 'OTHER']).default('DISTRIBUTOR'),
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name must be at least 2 characters')
    .max(150, 'Company name must be at most 150 characters'),
  contactPerson: z
    .string()
    .trim()
    .min(2, 'Contact person must be at least 2 characters')
    .max(100, 'Contact person must be at most 100 characters'),
  phone: indianPhoneSchema,
  alternatePhone: indianPhoneSchema.optional().or(z.literal('')),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().max(250).optional().or(z.literal('')),
  city: z.string().trim().default('Sultanpur'),
  state: z.string().trim().default('Uttar Pradesh'),
  pincode: indianPincodeSchema,
  gstin: gstinSchema.optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

export const supplierUpdateSchema = z.object({
  supplierType: z.enum(['DISTRIBUTOR', 'MANUFACTURER', 'DEALER', 'OTHER']).optional(),
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name must be at least 2 characters')
    .max(150, 'Company name must be at most 150 characters')
    .optional(),
  contactPerson: z
    .string()
    .trim()
    .min(2, 'Contact person must be at least 2 characters')
    .max(100, 'Contact person must be at most 100 characters')
    .optional(),
  phone: indianPhoneSchema.optional(),
  alternatePhone: indianPhoneSchema.optional().or(z.literal('')),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().max(250).optional().or(z.literal('')),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pincode: indianPincodeSchema.optional(),
  gstin: gstinSchema.optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const supplierStatusUpdateSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
  reason: z.string().trim().max(300).optional(),
});

export const supplierQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  supplierType: z.enum(['DISTRIBUTOR', 'MANUFACTURER', 'DEALER', 'OTHER']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  sortBy: z.enum(['createdAt', 'companyName', 'supplierCode']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type SupplierCreateInput = z.infer<typeof supplierCreateSchema>;
export type SupplierUpdateInput = z.infer<typeof supplierUpdateSchema>;
export type SupplierStatusUpdateInput = z.infer<typeof supplierStatusUpdateSchema>;
export type SupplierQuery = z.infer<typeof supplierQuerySchema>;
