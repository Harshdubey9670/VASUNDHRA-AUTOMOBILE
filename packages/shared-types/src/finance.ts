import type { SaleType, PaymentMode, PaymentStatus } from './sales.js';

export type { SaleType, PaymentMode, PaymentStatus };

export interface PaymentReceiptSummary {
  id: string;
  receiptNumber: string;
  saleId: string;
  customerId: string;
  amount: number;
  paymentMode: PaymentMode;
  transactionReference?: string;
  paymentStatus: PaymentStatus;
  receivedBy: string;
  receivedAt: string;
  notes?: string;
}

export interface InstallmentSummary {
  installmentNumber: number;
  dueDate: string;
  dueAmount: number;
  paidAmount: number;
  paidDate?: string;
  status: 'UPCOMING' | 'DUE' | 'OVERDUE' | 'PAID' | 'PARTIALLY_PAID';
}
