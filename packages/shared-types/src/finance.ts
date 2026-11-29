export type SaleType = 'FULL_PAYMENT' | 'FINANCED';

export type PaymentMode = 'CASH' | 'UPI' | 'NEFT_RTGS' | 'CHEQUE' | 'CARD';

export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';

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
