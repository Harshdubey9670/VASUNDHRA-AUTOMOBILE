import mongoose, { Schema, Document, Model } from 'mongoose';
import type {
  InterestMethod,
  InstallmentFrequency,
  PlanStatus,
  InstallmentPlanSummary,
  InstallmentPlanDetail,
  RestructureHistoryEntry,
} from '@autodesk/shared-types';

export interface IInstallmentPlan extends Document {
  planCode: string;
  saleId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  principalAmount: number;
  interestRateAnnualPercent: number;
  interestMethod: InterestMethod;
  totalInterestAmount: number;
  totalPayableAmount: number;
  downPaymentAmount: number;
  installmentCount: number;
  installmentFrequency: InstallmentFrequency;
  firstDueDate: Date;
  lastDueDate: Date;
  amountCollected: number;
  outstandingAmount: number;
  planStatus: PlanStatus;
  restructureHistory: Array<{
    restructuredAt: Date;
    restructuredBy: mongoose.Types.ObjectId;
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
  }>;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): InstallmentPlanSummary;
  toDetail(extra?: {
    saleDetails?: InstallmentPlanDetail['saleDetails'];
    installments?: InstallmentPlanDetail['installments'];
    recentPayments?: InstallmentPlanDetail['recentPayments'];
    createdByName?: string;
    updatedByName?: string;
    customerName?: string;
    customerPhone?: string;
    saleCode?: string;
  }): InstallmentPlanDetail;
}

const installmentPlanSchema = new Schema<IInstallmentPlan>(
  {
    planCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    saleId: {
      type: Schema.Types.ObjectId,
      ref: 'Sale',
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    principalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    interestRateAnnualPercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      default: 0,
    },
    interestMethod: {
      type: String,
      enum: ['ZERO_INTEREST', 'FLAT_RATE', 'REDUCING_BALANCE'],
      required: true,
      default: 'ZERO_INTEREST',
    },
    totalInterestAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    totalPayableAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    downPaymentAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    installmentCount: {
      type: Number,
      required: true,
      min: 1,
      max: 120,
    },
    installmentFrequency: {
      type: String,
      enum: ['WEEKLY', 'BIWEEKLY', 'MONTHLY'],
      required: true,
      default: 'MONTHLY',
    },
    firstDueDate: {
      type: Date,
      required: true,
    },
    lastDueDate: {
      type: Date,
      required: true,
    },
    amountCollected: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    outstandingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    planStatus: {
      type: String,
      enum: ['DRAFT', 'ACTIVE', 'COMPLETED', 'OVERDUE', 'CANCELLED', 'DEFAULTED'],
      required: true,
      default: 'DRAFT',
      index: true,
    },
    restructureHistory: [
      {
        restructuredAt: { type: Date, required: true },
        restructuredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, required: true },
        previousTerms: {
          principalAmount: Number,
          interestRateAnnualPercent: Number,
          interestMethod: String,
          installmentCount: Number,
          installmentFrequency: String,
          outstandingAmount: Number,
        },
        newTerms: {
          principalAmount: Number,
          interestRateAnnualPercent: Number,
          interestMethod: String,
          installmentCount: Number,
          installmentFrequency: String,
          outstandingAmount: Number,
        },
      },
    ],
    notes: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

installmentPlanSchema.index({ customerId: 1, planStatus: 1 });
installmentPlanSchema.index({ saleId: 1, planStatus: 1 });

installmentPlanSchema.methods.toSummary = function (
  this: IInstallmentPlan,
): InstallmentPlanSummary {
  const doc = this as unknown as Record<string, unknown>;
  const customer = doc.customerId as { fullName?: string; primaryPhone?: string } | undefined;
  const sale = doc.saleId as { saleCode?: string } | undefined;

  return {
    id: this._id.toString(),
    planCode: this.planCode,
    saleId: (this.saleId._id || this.saleId).toString(),
    saleCode: sale?.saleCode || '',
    customerId: (this.customerId._id || this.customerId).toString(),
    customerName: customer?.fullName || '',
    customerPhone: customer?.primaryPhone || '',
    principalAmount: this.principalAmount,
    interestRateAnnualPercent: this.interestRateAnnualPercent,
    interestMethod: this.interestMethod,
    totalInterestAmount: this.totalInterestAmount,
    totalPayableAmount: this.totalPayableAmount,
    downPaymentAmount: this.downPaymentAmount,
    installmentCount: this.installmentCount,
    installmentFrequency: this.installmentFrequency,
    firstDueDate: this.firstDueDate.toISOString(),
    lastDueDate: this.lastDueDate.toISOString(),
    amountCollected: this.amountCollected,
    outstandingAmount: this.outstandingAmount,
    planStatus: this.planStatus,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

installmentPlanSchema.methods.toDetail = function (
  this: IInstallmentPlan,
  extra?: {
    saleDetails?: InstallmentPlanDetail['saleDetails'];
    installments?: InstallmentPlanDetail['installments'];
    recentPayments?: InstallmentPlanDetail['recentPayments'];
    createdByName?: string;
    updatedByName?: string;
    customerName?: string;
    customerPhone?: string;
    saleCode?: string;
  },
): InstallmentPlanDetail {
  const summary = this.toSummary();

  if (extra?.customerName) summary.customerName = extra.customerName;
  if (extra?.customerPhone) summary.customerPhone = extra.customerPhone;
  if (extra?.saleCode) summary.saleCode = extra.saleCode;

  const restructureHistory: RestructureHistoryEntry[] = (this.restructureHistory || []).map(
    (entry) => ({
      restructuredAt: entry.restructuredAt.toISOString(),
      restructuredBy: {
        id: entry.restructuredBy.toString(),
        name: 'Authorized Staff',
      },
      reason: entry.reason,
      previousTerms: {
        principalAmount: entry.previousTerms.principalAmount,
        interestRateAnnualPercent: entry.previousTerms.interestRateAnnualPercent,
        interestMethod: entry.previousTerms.interestMethod as InterestMethod,
        installmentCount: entry.previousTerms.installmentCount,
        installmentFrequency: entry.previousTerms.installmentFrequency as InstallmentFrequency,
        outstandingAmount: entry.previousTerms.outstandingAmount,
      },
      newTerms: {
        principalAmount: entry.newTerms.principalAmount,
        interestRateAnnualPercent: entry.newTerms.interestRateAnnualPercent,
        interestMethod: entry.newTerms.interestMethod as InterestMethod,
        installmentCount: entry.newTerms.installmentCount,
        installmentFrequency: entry.newTerms.installmentFrequency as InstallmentFrequency,
        outstandingAmount: entry.newTerms.outstandingAmount,
      },
    }),
  );

  return {
    ...summary,
    saleDetails: extra?.saleDetails || {
      saleCode: summary.saleCode,
      grandTotal: this.totalPayableAmount + this.downPaymentAmount,
      amountPaidAtSale: this.downPaymentAmount,
      balanceAmount: this.outstandingAmount,
      vehicleModelName: 'Rickshaw Unit',
      chassisNumber: '',
    },
    installments: extra?.installments || [],
    recentPayments: extra?.recentPayments || [],
    restructureHistory,
    notes: this.notes,
    createdBy: {
      id: this.createdBy.toString(),
      name: extra?.createdByName || 'Staff',
    },
    updatedBy: {
      id: this.updatedBy.toString(),
      name: extra?.updatedByName || 'Staff',
    },
  };
};

export const InstallmentPlan: Model<IInstallmentPlan> =
  mongoose.models.InstallmentPlan ||
  mongoose.model<IInstallmentPlan>('InstallmentPlan', installmentPlanSchema);
