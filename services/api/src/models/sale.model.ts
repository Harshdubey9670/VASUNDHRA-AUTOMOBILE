import mongoose, { Schema, Document, Model } from 'mongoose';
import type {
  SaleType,
  SaleStatus,
  PaymentPlan,
  PaymentStatus,
  PaymentMode,
  CustomerBillingSnapshot,
  VehicleSaleSnapshot,
  DealershipSnapshot,
  TaxRuleSnapshot,
  ProposedInstallmentHandoff,
  SaleSummary,
  SaleDetail,
  VehicleType,
} from '@autodesk/shared-types';

export interface ISale extends Document {
  saleCode: string;
  invoiceNumber?: string;
  customerId: mongoose.Types.ObjectId;
  vehicleInventoryId: mongoose.Types.ObjectId;
  vehicleModelId: mongoose.Types.ObjectId;
  supplierId?: mongoose.Types.ObjectId;
  saleType: SaleType;
  saleStatus: SaleStatus;
  invoiceDate: Date;
  deliveryDate?: Date;

  // Financial values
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
  grandTotal: number;

  // Payment plan & progress
  paymentPlan: PaymentPlan;
  downPaymentAmount: number;
  financedInterestAmount: number;
  amountPaidAtSale: number;
  balanceAmount: number;
  waivedAmount: number;
  paymentStatus: PaymentStatus;
  paymentMode: PaymentMode;
  paymentReference?: string;

  // Snapshots
  customerSnapshot: CustomerBillingSnapshot;
  vehicleSnapshot: VehicleSaleSnapshot;
  dealershipSnapshot: DealershipSnapshot;
  taxRuleSnapshot: TaxRuleSnapshot;

  // Handoff to Module 05
  proposedInstallment?: ProposedInstallmentHandoff;

  // Reservation details
  reservedAt?: Date;
  reservedUntil?: Date;
  reservedBy?: mongoose.Types.ObjectId;
  reservationReference?: string;

  // Confirmation & cancellation
  confirmedAt?: Date;
  confirmedBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancellationReason?: string;

  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): SaleSummary;
  toDetail(): SaleDetail;
}

const customerBillingSnapshotSchema = new Schema(
  {
    customerId: { type: String, required: true },
    customerCode: { type: String, required: true },
    fullName: { type: String, required: true },
    customerType: { type: String, required: true },
    businessName: { type: String },
    phone: { type: String, required: true },
    email: { type: String },
    addressLine: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    stateCode: { type: String, required: true },
    pincode: { type: String, required: true },
    gstin: { type: String },
  },
  { _id: false },
);

const vehicleSaleSnapshotSchema = new Schema(
  {
    vehicleInventoryId: { type: String, required: true },
    stockCode: { type: String, required: true },
    vehicleModelId: { type: String, required: true },
    brand: { type: String, required: true },
    modelName: { type: String, required: true },
    variant: { type: String, required: true },
    vehicleType: { type: String, required: true },
    fuelType: { type: String, required: true },
    colour: { type: String, required: true },
    chassisNumber: { type: String, required: true },
    registrationNumber: { type: String, uppercase: true, trim: true },
    engineNumber: { type: String },
    motorNumber: { type: String },
    batteryDetails: {
      make: { type: String },
      capacity: { type: String },
      serialNumbers: [{ type: String }],
    },
    manufacturingYear: { type: Number, required: true },
  },
  { _id: false },
);

const dealershipSnapshotSchema = new Schema(
  {
    legalName: { type: String, required: true },
    tradeName: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    stateCode: { type: String, required: true },
    pincode: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    gstin: { type: String, required: true },
  },
  { _id: false },
);

const taxRuleSnapshotSchema = new Schema(
  {
    taxRuleId: { type: String },
    ruleName: { type: String, required: true },
    hsnCode: { type: String, required: true },
    taxRate: { type: Number, required: true },
    cgstRate: { type: Number, required: true },
    sgstRate: { type: Number, required: true },
    igstRate: { type: Number, required: true },
    isInterState: { type: Boolean, required: true },
    pricingMode: { type: String, required: true },
  },
  { _id: false },
);

const proposedInstallmentSchema = new Schema(
  {
    proposedInstallmentCount: { type: Number },
    proposedInstallmentAmount: { type: Number },
    proposedFirstDueDate: { type: String },
    proposedFrequency: { type: String, enum: ['MONTHLY', 'WEEKLY'], default: 'MONTHLY' },
    financedAmount: { type: Number },
    interestRateAnnualPercent: { type: Number },
    installmentPlanNotes: { type: String },
  },
  { _id: false },
);

const saleSchema = new Schema<ISale>(
  {
    saleCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    invoiceNumber: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    vehicleInventoryId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleInventory',
      required: true,
    },
    vehicleModelId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleModel',
      required: true,
      index: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
    },
    saleType: {
      type: String,
      enum: ['FULL_PAYMENT', 'INSTALLMENT'],
      required: true,
      index: true,
    },
    saleStatus: {
      type: String,
      enum: ['DRAFT', 'RESERVED', 'CONFIRMED', 'CANCELLED'],
      default: 'DRAFT',
      index: true,
    },
    invoiceDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    deliveryDate: { type: Date },

    // Financial values
    vehiclePrice: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxableAmount: { type: Number, required: true, min: 0 },
    cgstRate: { type: Number, default: 0, min: 0 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstRate: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    igstRate: { type: Number, default: 0, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, min: 0 },

    // Payment plan
    paymentPlan: {
      type: String,
      enum: ['FULL_PAYMENT', 'DOWN_PAYMENT_INSTALLMENT'],
      required: true,
    },
    downPaymentAmount: { type: Number, default: 0, min: 0 },
    financedInterestAmount: { type: Number, default: 0, min: 0 },
    amountPaidAtSale: { type: Number, default: 0, min: 0 },
    balanceAmount: { type: Number, default: 0, min: 0 },
    waivedAmount: { type: Number, default: 0, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PARTIALLY_PAID', 'PAID'],
      default: 'UNPAID',
      index: true,
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER', 'NOT_RECORDED'],
      default: 'NOT_RECORDED',
    },
    paymentReference: { type: String, trim: true },

    // Snapshots
    customerSnapshot: { type: customerBillingSnapshotSchema, required: true },
    vehicleSnapshot: { type: vehicleSaleSnapshotSchema, required: true },
    dealershipSnapshot: { type: dealershipSnapshotSchema, required: true },
    taxRuleSnapshot: { type: taxRuleSnapshotSchema, required: true },

    // Installment handoff
    proposedInstallment: { type: proposedInstallmentSchema },

    // Reservation details
    reservedAt: { type: Date },
    reservedUntil: { type: Date },
    reservedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reservationReference: { type: String, trim: true },

    // Confirmation & cancellation
    confirmedAt: { type: Date },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true },

    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
  },
);

// Crucial: Only ONE active (non-cancelled) sale can exist for a physical vehicle at any time!
saleSchema.index(
  { vehicleInventoryId: 1 },
  {
    unique: true,
    partialFilterExpression: { saleStatus: { $in: ['DRAFT', 'RESERVED', 'CONFIRMED'] } },
  },
);

saleSchema.methods.toSummary = function (): SaleSummary {
  return {
    id: this._id.toString(),
    saleCode: this.saleCode,
    invoiceNumber: this.invoiceNumber,
    customerId: this.customerId ? this.customerId.toString() : this.customerSnapshot.customerId,
    customerName: this.customerSnapshot.fullName,
    customerPhone: this.customerSnapshot.phone,
    vehicleInventoryId: this.vehicleInventoryId
      ? this.vehicleInventoryId.toString()
      : this.vehicleSnapshot.vehicleInventoryId,
    vehicleModelName: `${this.vehicleSnapshot.brand} ${this.vehicleSnapshot.modelName}`,
    chassisNumber: this.vehicleSnapshot.chassisNumber,
    registrationNumber: this.vehicleSnapshot.registrationNumber,
    vehicleType: this.vehicleSnapshot.vehicleType as VehicleType,
    saleType: this.saleType,
    saleStatus: this.saleStatus,
    invoiceDate: this.invoiceDate ? this.invoiceDate.toISOString() : this.createdAt.toISOString(),
    deliveryDate: this.deliveryDate ? this.deliveryDate.toISOString() : undefined,
    grandTotal: this.grandTotal,
    financedInterestAmount: this.financedInterestAmount || 0,
    amountPaidAtSale: this.amountPaidAtSale,
    balanceAmount: this.balanceAmount,
    waivedAmount: this.waivedAmount || 0,
    paymentStatus: this.paymentStatus,
    paymentMode: this.paymentMode,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

saleSchema.methods.toDetail = function (): SaleDetail {
  return {
    ...this.toSummary(),
    vehicleModelId: this.vehicleModelId
      ? this.vehicleModelId.toString()
      : this.vehicleSnapshot.vehicleModelId,
    supplierId: this.supplierId ? this.supplierId.toString() : undefined,
    paymentPlan: this.paymentPlan,
    vehiclePrice: this.vehiclePrice,
    discountAmount: this.discountAmount,
    taxableAmount: this.taxableAmount,
    cgstRate: this.cgstRate,
    cgstAmount: this.cgstAmount,
    sgstRate: this.sgstRate,
    sgstAmount: this.sgstAmount,
    igstRate: this.igstRate,
    igstAmount: this.igstAmount,
    additionalCharges: this.additionalCharges,
    roundOff: this.roundOff,
    downPaymentAmount: this.downPaymentAmount,
    paymentReference: this.paymentReference,
    customerSnapshot: this.customerSnapshot,
    vehicleSnapshot: this.vehicleSnapshot,
    dealershipSnapshot: this.dealershipSnapshot,
    taxRuleSnapshot: this.taxRuleSnapshot,
    proposedInstallment: this.proposedInstallment,
    reservedAt: this.reservedAt ? this.reservedAt.toISOString() : undefined,
    reservedUntil: this.reservedUntil ? this.reservedUntil.toISOString() : undefined,
    reservedBy: this.reservedBy ? this.reservedBy.toString() : undefined,
    reservationReference: this.reservationReference,
    confirmedAt: this.confirmedAt ? this.confirmedAt.toISOString() : undefined,
    confirmedBy: this.confirmedBy ? this.confirmedBy.toString() : undefined,
    cancelledAt: this.cancelledAt ? this.cancelledAt.toISOString() : undefined,
    cancelledBy: this.cancelledBy ? this.cancelledBy.toString() : undefined,
    cancellationReason: this.cancellationReason,
    notes: this.notes,
    createdBy: this.createdBy ? this.createdBy.toString() : '',
    updatedBy: this.updatedBy ? this.updatedBy.toString() : '',
  };
};

export const Sale: Model<ISale> = mongoose.models.Sale || mongoose.model<ISale>('Sale', saleSchema);
