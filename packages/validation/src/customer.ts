import { z } from 'zod';
import { indianPhoneSchema, indianPincodeSchema } from './common.js';

export const customerAddressSchema = z.object({
  street: z.string().trim().min(3, 'Street address is required'),
  locality: z.string().trim().min(2, 'Locality/Village is required'),
  city: z.string().trim().default('Sultanpur'),
  district: z.string().trim().default('Sultanpur'),
  state: z.string().trim().default('Uttar Pradesh'),
  pincode: indianPincodeSchema,
});

export const customerCreateSchema = z.object({
  fullName: z.string().trim().min(3, 'Full name is required'),
  phone: indianPhoneSchema,
  alternatePhone: indianPhoneSchema.optional(),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  address: customerAddressSchema,
});

export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;
