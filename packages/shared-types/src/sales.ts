import type { VehicleType, FuelType } from './vehicle.js';
import type { CustomerType } from './customer.js';

export type SaleType = 'FULL_PAYMENT' | 'INSTALLMENT';

export type SaleStatus = 'DRAFT' | 'RESERVED' | 'CONFIRMED' | 'CANCELLED';

export type PaymentPlan = 'FULL_PAYMENT' | 'DOWN_PAYMENT_INSTALLMENT';

export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER' | 'NOT_RECORDED';

export type PricingMode = 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE';

export interface CustomerBillingSnapshot {
  customerId: string;
  customerCode: string;
  fullName: string;
  customerType: CustomerType;
  businessName?: string;
  phone: string;
  email?: string;
  addressLine: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  gstin?: string;
}

export interface VehicleSaleSnapshot {
  vehicleInventoryId: string;
  stockCode: string;
  vehicleModelId: string;
  brand: string;
  modelName: string;
  variant: string;
  vehicleType: VehicleType;
  fuelType: FuelType;
  colour: string;
  chassisNumber: string;
  registrationNumber?: string;
  engineNumber?: string;
  motorNumber?: string;
  batteryDetails?: {
    make?: string;
    capacity?: string;
    serialNumbers?: string[];
  };
  manufacturingYear: number;
}

export interface DealershipSnapshot {
  legalName: string;
  tradeName: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  gstin: string;
}

export interface TaxRuleSnapshot {
  taxRuleId?: string;
  ruleName: string;
  hsnCode: string;
  taxRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  isInterState: boolean;
  pricingMode: PricingMode;
}

export interface ProposedInstallmentHandoff {
  proposedInstallmentCount?: number;
  proposedInstallmentAmount?: number;
  proposedFirstDueDate?: string;
  proposedFrequency?: 'MONTHLY' | 'WEEKLY';
  financedAmount?: number;
  interestRateAnnualPercent?: number;
  installmentPlanNotes?: string;
}

export interface SaleSummary {
  id: string;
  saleCode: string;
  invoiceNumber?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleInventoryId: string;
  vehicleModelName: string;
  chassisNumber: string;
  registrationNumber?: string;
  vehicleType: VehicleType;
  saleType: SaleType;
  saleStatus: SaleStatus;
  invoiceDate: string;
  deliveryDate?: string;
  grandTotal: number;
  financedInterestAmount?: number;
  amountPaidAtSale: number;
  balanceAmount: number;
  waivedAmount?: number;
  paymentStatus: PaymentStatus;
  paymentMode: PaymentMode;
  createdAt: string;
  updatedAt: string;
}

export interface SaleDetail extends SaleSummary {
  vehicleModelId: string;
  supplierId?: string;
  paymentPlan: PaymentPlan;

  // Financial details
  vehiclePrice: number;
  discountAmount: number;
  taxableAmount: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  additionalCharges: number;
  roundOff: number;
  downPaymentAmount: number;
  paymentReference?: string;

  // Snapshots
  customerSnapshot: CustomerBillingSnapshot;
  vehicleSnapshot: VehicleSaleSnapshot;
  dealershipSnapshot: DealershipSnapshot;
  taxRuleSnapshot: TaxRuleSnapshot;

  // Handoff to Module 05
  proposedInstallment?: ProposedInstallmentHandoff;

  // Reservation & audit
  reservedAt?: string;
  reservedUntil?: string;
  reservedBy?: string;
  reservationReference?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  notes?: string;
  createdBy: string;
  updatedBy: string;
}

export interface TaxRuleSummary {
  id: string;
  ruleName: string;
  vehicleType: VehicleType | 'ALL';
  fuelType: FuelType | 'ALL';
  hsnCode: string;
  taxRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  pricingMode: PricingMode;
  isInterStateDefault: boolean;
  description?: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface TaxRuleDetail extends TaxRuleSummary {
  createdBy: string;
  updatedBy: string;
}

export interface TaxCalculationResult {
  basePrice: number;
  discountAmount: number;
  netTaxableVehicle: number;
  additionalCharges: number;
  taxableAmount: number;
  hsnCode: string;
  taxRate: number;
  isInterState: boolean;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalTax: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
}

export interface SalesDashboardSummary {
  totalConfirmedSales: number;
  salesToday: number;
  salesThisMonth: number;
  fullPaymentCount: number;
  installmentCount: number;
  totalInvoiceValue: number;
  totalAmountPaid: number;
  totalOutstandingBalance: number;
  totalDiscounts: number;
  totalTaxCollected: number;
  cgstCollected: number;
  sgstCollected: number;
  igstCollected: number;
  cancelledSalesCount: number;
  vehiclesSoldByType: {
    autoRickshaw: number;
    eRickshaw: number;
  };
  salesByStatus: Record<SaleStatus, number>;
}
