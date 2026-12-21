import type { SaleType, PaymentMode, PaymentStatus } from './sales.js';
import type { VehicleType } from './vehicle.js';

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
  totalEmiPayableOutstanding: number;
  totalCashCollected: number;
  totalWaivedAmount: number;
  totalReversedAmount: number;
  totalReversedPaymentsCount: number;
  totalSalesOutstanding: number;
  upcomingInstallmentsCount: number;
  upcomingInstallmentsAmount: number;
  totalCollectionsToday: number;
  totalCollectionsThisMonth: number;
  overdueInstallmentAmount: number;
  activeFinancingPlansCount: number;
  completedFinancingPlansCount: number;
  overdueFinancingPlansCount: number;
  draftFinancingPlansCount: number;
  cancelledFinancingPlansCount: number;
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

export interface CustomerListReportItem {
  customerId: string;
  customerCode: string;
  fullName: string;
  customerType: 'INDIVIDUAL' | 'BUSINESS';
  primaryPhone: string;
  city: string;
  state: string;
  pincode: string;
  kycStatus: string;
  registeredAt: string;
  salesCount: number;
  totalPurchased: number;
  totalPaid: number;
  totalWaived: number;
  totalOutstanding: number;
}

export interface SalesRegisterReportItem {
  saleId: string;
  saleCode: string;
  invoiceNumber?: string;
  invoiceDate: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  vehicleType: VehicleType;
  vehicleModelName: string;
  chassisNumber: string;
  registrationNumber?: string;
  saleType: SaleType;
  saleStatus: string;
  paymentStatus: PaymentStatus;
  taxableAmount: number;
  totalTax: number;
  grandTotal: number;
  financedInterestAmount: number;
  downPaymentAmount: number;
  amountPaidAtSale: number;
  waivedAmount: number;
  balanceAmount: number;
}

export interface PaymentRegisterReportItem {
  paymentId: string;
  paymentCode: string;
  receiptNumber: string;
  paymentDate: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  saleCode: string;
  planCode?: string;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  paymentPurpose: PaymentPurpose;
  paymentAmount: number;
  allocatedAmount: number;
  paymentStatus: PaymentTransactionStatus;
  collectedByName: string;
}

export interface CustomerOutstandingReportItem {
  customerId: string;
  customerCode: string;
  fullName: string;
  primaryPhone: string;
  confirmedSalesCount: number;
  activePlansCount: number;
  overduePlansCount: number;
  totalSaleAmount: number;
  totalFinancedInterest: number;
  totalPayableWithInterest: number;
  totalCashPaid: number;
  totalWaived: number;
  totalOutstandingBalance: number;
  installmentsPaidCount: number;
  installmentsPendingCount: number;
  installmentsOverdueCount: number;
  nextEmiDueDate?: string;
  nextEmiAmount?: number;
  accountStatus: 'OVERDUE' | 'ACTIVE_EMI' | 'UNPAID_BALANCE' | 'FULLY_PAID';
}
