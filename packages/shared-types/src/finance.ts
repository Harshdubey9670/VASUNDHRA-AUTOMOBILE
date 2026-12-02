import type { SaleType, PaymentMode, PaymentStatus } from './sales.js';

export type { SaleType, PaymentMode, PaymentStatus };

export type InterestMethod = 'ZERO_INTEREST' | 'FLAT_RATE' | 'REDUCING_BALANCE';
export type InstallmentFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type PlanStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED' | 'DEFAULTED';
export type InstallmentStatus =
  'UPCOMING' | 'DUE' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'WAIVED';
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';
export type PaymentTransactionStatus = 'COMPLETED' | 'PENDING' | 'FAILED' | 'REVERSED';
export type PaymentPurpose =
  'DOWN_PAYMENT' | 'INSTALLMENT' | 'PARTIAL_PAYMENT' | 'FULL_SETTLEMENT' | 'OTHER';

export interface InstallmentPlanSummary {
  id: string;
  planCode: string;
  saleId: string;
  saleCode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  principalAmount: number;
  interestRateAnnualPercent: number;
  interestMethod: InterestMethod;
  totalInterestAmount: number;
  totalPayableAmount: number;
  downPaymentAmount: number;
  installmentCount: number;
  installmentFrequency: InstallmentFrequency;
  firstDueDate: string;
  lastDueDate: string;
  amountCollected: number;
  outstandingAmount: number;
  planStatus: PlanStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RestructureHistoryEntry {
  restructuredAt: string;
  restructuredBy: { id: string; name: string };
  reason: string;
  previousTerms: {
    principalAmount: number;
    interestRateAnnualPercent: number;
    interestMethod: InterestMethod;
    installmentCount: number;
    installmentFrequency: InstallmentFrequency;
    outstandingAmount: number;
  };
  newTerms: {
    principalAmount: number;
    interestRateAnnualPercent: number;
    interestMethod: InterestMethod;
    installmentCount: number;
    installmentFrequency: InstallmentFrequency;
    outstandingAmount: number;
  };
}

export interface InstallmentPlanDetail extends InstallmentPlanSummary {
  saleDetails: {
    saleCode: string;
    invoiceNumber?: string;
    grandTotal: number;
    amountPaidAtSale: number;
    balanceAmount: number;
    vehicleModelName: string;
    chassisNumber: string;
  };
  installments: InstallmentSummary[];
  recentPayments: PaymentSummary[];
  restructureHistory: RestructureHistoryEntry[];
  notes?: string;
  createdBy: { id: string; name: string };
  updatedBy?: { id: string; name: string };
}

export interface InstallmentSummary {
  id: string;
  installmentPlanId: string;
  saleId: string;
  customerId: string;
  installmentNumber: number;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  amountPaid: number;
  remainingAmount: number;
  installmentStatus: InstallmentStatus;
  paidAt?: string;
  daysOverdue?: number;
  waiverReason?: string;
  waivedBy?: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAllocationSummary {
  id: string;
  paymentId: string;
  installmentId: string;
  installmentNumber: number;
  allocatedAmount: number;
  allocationDate: string;
  allocatedBy: { id: string; name: string };
}

export interface PaymentSummary {
  id: string;
  paymentCode: string;
  receiptNumber: string;
  saleId: string;
  saleCode: string;
  installmentPlanId?: string;
  planCode?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  paymentAmount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  paymentStatus: PaymentTransactionStatus;
  paymentPurpose: PaymentPurpose;
  allocatedAmount: number;
  unallocatedAmount: number;
  notes?: string;
  collectedBy: { id: string; name: string };
  createdAt: string;
}

export interface PaymentDetail extends PaymentSummary {
  saleInvoiceNumber?: string;
  vehicleModelName?: string;
  chassisNumber?: string;
  previousOutstandingBalance?: number;
  remainingOutstandingBalance?: number;
  allocations: PaymentAllocationSummary[];
  verifiedBy?: { id: string; name: string };
  reversedAt?: string;
  reversedBy?: { id: string; name: string };
  reversalReason?: string;
}

export interface FinancialDashboardSummary {
  totalFinancedAmount: number;
  totalDownPaymentsCollected: number;
  totalInstallmentCollections: number;
  totalOutstandingPrincipal: number;
  totalOutstandingInterest: number;
  totalCollectionsToday: number;
  totalCollectionsThisMonth: number;
  overdueInstallmentAmount: number;
  activeFinancingPlansCount: number;
  completedFinancingPlansCount: number;
  overdueFinancingPlansCount: number;
  collectionsByMethod: {
    cash: number;
    upi: number;
    bankTransfer: number;
    cheque: number;
  };
  collectionsByPurpose: {
    downPayment: number;
    installment: number;
    partialPayment: number;
    fullSettlement: number;
    other: number;
  };
  recentPayments: PaymentSummary[];
}

export interface DailyCollectionReportItem {
  date: string;
  totalAmount: number;
  cashAmount: number;
  upiAmount: number;
  bankAmount: number;
  chequeAmount: number;
  paymentCount: number;
}

export interface OverdueInstallmentReportItem {
  installmentId: string;
  installmentNumber: number;
  planId: string;
  planCode: string;
  saleId: string;
  saleCode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  dueDate: string;
  totalDue: number;
  amountPaid: number;
  remainingAmount: number;
  daysOverdue: number;
}
