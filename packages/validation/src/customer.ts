import { z } from 'zod';
import { indianPhoneSchema, indianPincodeSchema, panCardSchema } from './common.js';

export const customerAddressSchema = z.object({
  houseOrVillage: z.string().trim().max(100).optional().or(z.literal('')),
  postOffice: z.string().trim().max(100).optional().or(z.literal('')),
  street: z.string().trim().max(150).optional().or(z.literal('')),
  locality: z.string().trim().max(100).optional().or(z.literal('')),
  city: z.string().trim().default('Sultanpur'),
  district: z.string().trim().default('Sultanpur'),
  state: z.string().trim().default('Uttar Pradesh'),
  pincode: indianPincodeSchema,
  addressType: z.enum(['PRESENT', 'PERMANENT', 'BUSINESS']).default('PRESENT'),
});

export const customerCreateSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must be at most 100 characters'),
    customerType: z.enum(['INDIVIDUAL', 'BUSINESS']).default('INDIVIDUAL'),
    businessName: z.string().trim().max(150).optional().or(z.literal('')),
    fatherOrGuardianName: z.string().trim().max(100).optional().or(z.literal('')),
    dateOfBirth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in YYYY-MM-DD format')
      .optional()
      .or(z.literal('')),
    occupation: z.string().trim().max(100).optional().or(z.literal('')),
    primaryPhone: indianPhoneSchema.optional(),
    phone: indianPhoneSchema.optional(), // Alias support
    alternatePhone: indianPhoneSchema.optional().or(z.literal('')),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid email address')
      .optional()
      .or(z.literal('')),
    address: customerAddressSchema,
    aadhaarLastFour: z
      .string()
      .trim()
      .regex(/^\d{4}$/, 'Aadhaar must be the last 4 digits only (e.g. 1234)')
      .optional()
      .or(z.literal('')),
    panNumber: panCardSchema.optional().or(z.literal('')),
    notes: z.string().trim().max(1000).optional().or(z.literal('')),
    consentGiven: z.boolean().optional().default(true),
    consentPurpose: z
      .string()
      .trim()
      .max(200)
      .optional()
      .default('Vehicle purchase and KYC processing'),
    allowDuplicatePhone: z.boolean().optional().default(false),
  })
  .transform((data) => {
    const finalPhone = data.primaryPhone || data.phone;
    if (!finalPhone) {
      throw new Error('Primary phone number is required');
    }
    return {
      ...data,
      primaryPhone: finalPhone,
      phone: finalPhone,
    };
  })
  .refine(
    (data) => {
      if (
        data.customerType === 'BUSINESS' &&
        (!data.businessName || data.businessName.trim().length === 0)
      ) {
        return false;
      }
      return true;
    },
    {
      message: 'Business name is required when customer type is BUSINESS',
      path: ['businessName'],
    },
  )
  .refine(
    (data) => {
      if (data.alternatePhone && data.alternatePhone === data.primaryPhone) {
        return false;
      }
      return true;
    },
    {
      message: 'Alternate phone number cannot be the same as primary phone number',
      path: ['alternatePhone'],
    },
  );

export const customerUpdateSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must be at most 100 characters')
      .optional(),
    customerType: z.enum(['INDIVIDUAL', 'BUSINESS']).optional(),
    businessName: z.string().trim().max(150).optional().or(z.literal('')),
    fatherOrGuardianName: z.string().trim().max(100).optional().or(z.literal('')),
    dateOfBirth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in YYYY-MM-DD format')
      .optional()
      .or(z.literal('')),
    occupation: z.string().trim().max(100).optional().or(z.literal('')),
    primaryPhone: indianPhoneSchema.optional(),
    phone: indianPhoneSchema.optional(),
    alternatePhone: indianPhoneSchema.optional().or(z.literal('')),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid email address')
      .optional()
      .or(z.literal('')),
    address: customerAddressSchema.partial().optional(),
    aadhaarLastFour: z
      .string()
      .trim()
      .regex(/^\d{4}$/, 'Aadhaar must be the last 4 digits only')
      .optional()
      .or(z.literal('')),
    panNumber: panCardSchema.optional().or(z.literal('')),
    notes: z.string().trim().max(1000).optional().or(z.literal('')),
    consentGiven: z.boolean().optional(),
    consentPurpose: z.string().trim().max(200).optional(),
    allowDuplicatePhone: z.boolean().optional(),
  })
  .transform((data) => {
    const finalPhone = data.primaryPhone || data.phone;
    return {
      ...data,
      ...(finalPhone ? { primaryPhone: finalPhone, phone: finalPhone } : {}),
    };
  });

export const kycStatusUpdateSchema = z
  .object({
    kycStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED']),
    remarks: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => {
      if (data.kycStatus === 'REJECTED' && (!data.remarks || data.remarks.trim().length === 0)) {
        return false;
      }
      return true;
    },
    {
      message: 'Remarks explaining the reason are required when rejecting KYC',
      path: ['remarks'],
    },
  );

export const customerDocumentTypeSchema = z.enum([
  'AADHAAR',
  'PAN',
  'DRIVING_LICENSE',
  'PASSPORT_PHOTO',
  'ADDRESS_PROOF',
  'OTHER',
]);

export const customerDocumentUploadBodySchema = z.object({
  documentType: customerDocumentTypeSchema,
});

export const customerDocumentStatusUpdateSchema = z
  .object({
    documentStatus: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED']),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => {
      if (
        data.documentStatus === 'REJECTED' &&
        (!data.rejectionReason || data.rejectionReason.trim().length === 0)
      ) {
        return false;
      }
      return true;
    },
    {
      message: 'Rejection reason is required when rejecting a document',
      path: ['rejectionReason'],
    },
  );

export const customerQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  customerType: z.enum(['INDIVIDUAL', 'BUSINESS']).optional(),
  kycStatus: z.enum(['NOT_STARTED', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED']).optional(),
  includeArchived: z
    .union([z.boolean(), z.string()])
    .transform((val) => val === true || val === 'true')
    .optional()
    .default(false),
  sortBy: z.enum(['createdAt', 'fullName', 'customerCode', 'kycStatus']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;
export type CustomerUpdateInput = z.infer<typeof customerUpdateSchema>;
export type KycStatusUpdateInput = z.infer<typeof kycStatusUpdateSchema>;
export type CustomerDocumentStatusUpdateInput = z.infer<typeof customerDocumentStatusUpdateSchema>;
export type CustomerQuery = z.infer<typeof customerQuerySchema>;
