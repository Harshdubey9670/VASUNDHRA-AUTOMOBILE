import { z } from 'zod';
import { objectIdSchema } from './common.js';

export const paymentRecordSchema = z.object({
  saleId: objectIdSchema,
  customerId: objectIdSchema,
  amount: z.number().positive('Amount must be positive'),
  paymentMode: z.enum(['CASH', 'UPI', 'NEFT_RTGS', 'CHEQUE', 'CARD']),
  transactionReference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export type PaymentRecordInput = z.infer<typeof paymentRecordSchema>;
