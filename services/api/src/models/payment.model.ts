import mongoose, { Schema, Document, Model } from 'mongoose';
import type {
  PaymentMethod,
  PaymentTransactionStatus,
  PaymentPurpose,
  PaymentSummary,
  PaymentDetail,
} from '@autodesk/shared-types';

export interface IPayment extends Document {
  paymentCode: string;
  receiptNumber: string;
  idempotencyKey?: string;
  saleId: mongoose.Types.ObjectId;
  installmentPlanId?: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  paymentAmount: number;
  paymentDate: Date;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  paymentStatus: PaymentTransactionStatus;
  paymentPurpose: PaymentPurpose;
  allocatedAmount: number;
  unallocatedAmount: number;
  notes?: string;
  collectedBy: mongoose.Types.ObjectId;
  verifiedBy?: mongoose.Types.ObjectId;
  reversedAt?: Date;
  reversedBy?: mongoose.Types.ObjectId;
  reversalReason?: string;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): PaymentSummary;
  toDetail(extra?: {
    saleInvoiceNumber?: string;
    vehicleModelName?: string;
    chassisNumber?: string;
    previousOutstandingBalance?: number;
    remainingOutstandingBalance?: number;
    allocations?: PaymentDetail['allocations'];
    collectedByName?: string;
    verifiedByName?: string;
    reversedByName?: string;
    customerName?: string;
    customerPhone?: string;
    saleCode?: string;
    planCode?: string;
  }): PaymentDetail;
}

const paymentSchema = new Schema<IPayment>(
  {
    paymentCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
      trim: true,
    },
    saleId: {
      type: Schema.Types.ObjectId,
      ref: 'Sale',
      required: true,
      index: true,
    },
    installmentPlanId: {
      type: Schema.Types.ObjectId,
      ref: 'InstallmentPlan',
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    paymentAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    paymentDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'],
      required: true,
      index: true,
    },
    transactionReference: {
      type: String,
      trim: true,
    },
    paymentStatus: {
      type: String,
      enum: ['COMPLETED', 'PENDING', 'FAILED', 'REVERSED'],
      required: true,
      default: 'COMPLETED',
      index: true,
    },
    paymentPurpose: {
      type: String,
      enum: ['DOWN_PAYMENT', 'INSTALLMENT', 'PARTIAL_PAYMENT', 'FULL_SETTLEMENT', 'OTHER'],
      required: true,
      default: 'INSTALLMENT',
    },
    allocatedAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    unallocatedAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
    },
    collectedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reversedAt: {
      type: Date,
    },
    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reversalReason: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

paymentSchema.index({ customerId: 1, paymentDate: -1 });
paymentSchema.index({ saleId: 1, paymentStatus: 1 });

paymentSchema.methods.toSummary = function (this: IPayment): PaymentSummary {
  const doc = this as unknown as Record<string, unknown>;
  const customer = doc.customerId as { fullName?: string; primaryPhone?: string } | undefined;
  const sale = doc.saleId as { saleCode?: string } | undefined;
  const plan = doc.installmentPlanId as { planCode?: string } | undefined;
  const collector = doc.collectedBy as { name?: string; fullName?: string } | undefined;

  return {
    id: this._id.toString(),
    paymentCode: this.paymentCode,
    receiptNumber: this.receiptNumber,
    saleId: (this.saleId._id || this.saleId).toString(),
    saleCode: sale?.saleCode || '',
    installmentPlanId: this.installmentPlanId
      ? (this.installmentPlanId._id || this.installmentPlanId).toString()
      : undefined,
    planCode: plan?.planCode,
    customerId: (this.customerId._id || this.customerId).toString(),
    customerName: customer?.fullName || '',
    customerPhone: customer?.primaryPhone || '',
    paymentAmount: this.paymentAmount,
    paymentDate: this.paymentDate.toISOString(),
    paymentMethod: this.paymentMethod,
    transactionReference: this.transactionReference,
    paymentStatus: this.paymentStatus,
    paymentPurpose: this.paymentPurpose,
    allocatedAmount: this.allocatedAmount,
    unallocatedAmount: this.unallocatedAmount,
    notes: this.notes,
    collectedBy: {
      id: (this.collectedBy._id || this.collectedBy).toString(),
      name: collector?.name || collector?.fullName || 'Dealership Staff',
    },
    createdAt: this.createdAt.toISOString(),
  };
};

paymentSchema.methods.toDetail = function (
  this: IPayment,
  extra?: {
    saleInvoiceNumber?: string;
    vehicleModelName?: string;
    chassisNumber?: string;
    previousOutstandingBalance?: number;
    remainingOutstandingBalance?: number;
    allocations?: PaymentDetail['allocations'];
    collectedByName?: string;
    verifiedByName?: string;
    reversedByName?: string;
    customerName?: string;
    customerPhone?: string;
    saleCode?: string;
    planCode?: string;
  },
): PaymentDetail {
  const summary = this.toSummary();

  if (extra?.customerName) summary.customerName = extra.customerName;
  if (extra?.customerPhone) summary.customerPhone = extra.customerPhone;
  if (extra?.saleCode) summary.saleCode = extra.saleCode;
  if (extra?.planCode) summary.planCode = extra.planCode;
  if (extra?.collectedByName) summary.collectedBy.name = extra.collectedByName;

  return {
    ...summary,
    saleInvoiceNumber: extra?.saleInvoiceNumber,
    vehicleModelName: extra?.vehicleModelName,
    chassisNumber: extra?.chassisNumber,
    previousOutstandingBalance: extra?.previousOutstandingBalance,
    remainingOutstandingBalance: extra?.remainingOutstandingBalance,
    allocations: extra?.allocations || [],
    verifiedBy: this.verifiedBy
      ? {
          id: (this.verifiedBy._id || this.verifiedBy).toString(),
          name: extra?.verifiedByName || 'Verifier',
        }
      : undefined,
    reversedAt: this.reversedAt ? this.reversedAt.toISOString() : undefined,
    reversedBy: this.reversedBy
      ? {
          id: (this.reversedBy._id || this.reversedBy).toString(),
          name: extra?.reversedByName || 'Admin',
        }
      : undefined,
    reversalReason: this.reversalReason,
  };
};

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>('Payment', paymentSchema);
