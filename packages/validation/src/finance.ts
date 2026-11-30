import { z } from 'zod';
import { objectIdSchema } from './common.js';
import { paymentModeEnum } from './sales.js';

export const paymentRecordSchema = z.object({
  saleId: objectIdSchema,
  customerId: objectIdSchema,
  amount: z.number().positive('Amount must be positive'),
  paymentMode: paymentModeEnum,
  transactionReference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export type PaymentRecordInput = z.infer<typeof paymentRecordSchema>;
