import mongoose, { Schema, Document, Model } from 'mongoose';
import type { InstallmentStatus, InstallmentSummary } from '@autodesk/shared-types';

export interface IInstallment extends Document {
  installmentPlanId: mongoose.Types.ObjectId;
  saleId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  installmentNumber: number;
  dueDate: Date;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  amountPaid: number;
  remainingAmount: number;
  installmentStatus: InstallmentStatus;
  paidAt?: Date;
  waiverReason?: string;
  waivedBy?: mongoose.Types.ObjectId;
  waivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): InstallmentSummary;
}

const installmentSchema = new Schema<IInstallment>(
  {
    installmentPlanId: {
      type: Schema.Types.ObjectId,
      ref: 'InstallmentPlan',
      required: true,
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
    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    dueDate: {
      type: Date,
      required: true,
      index: true,
    },
    principalDue: {
      type: Number,
      required: true,
      min: 0,
    },
    interestDue: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    totalDue: {
      type: Number,
      required: true,
      min: 0,
    },
    amountPaid: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    remainingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    installmentStatus: {
      type: String,
      enum: ['UPCOMING', 'DUE', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'WAIVED'],
      required: true,
      default: 'UPCOMING',
      index: true,
    },
    paidAt: {
      type: Date,
    },
    waiverReason: {
      type: String,
      trim: true,
    },
    waivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    waivedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

// Unique compound index on (installmentPlanId, installmentNumber) preventing duplicates
installmentSchema.index({ installmentPlanId: 1, installmentNumber: 1 }, { unique: true });
installmentSchema.index({ customerId: 1, installmentStatus: 1 });
installmentSchema.index({ dueDate: 1, installmentStatus: 1 });

installmentSchema.methods.toSummary = function (this: IInstallment): InstallmentSummary {
  const now = new Date();
  const isOverdue =
    this.installmentStatus === 'OVERDUE' ||
    (this.dueDate < now &&
      this.remainingAmount > 0 &&
      this.installmentStatus !== 'WAIVED' &&
      this.installmentStatus !== 'PAID');
  const daysOverdue = isOverdue
    ? Math.max(0, Math.floor((now.getTime() - this.dueDate.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  return {
    id: this._id.toString(),
    installmentPlanId: this.installmentPlanId.toString(),
    saleId: this.saleId.toString(),
    customerId: this.customerId.toString(),
    installmentNumber: this.installmentNumber,
    dueDate: this.dueDate.toISOString(),
    principalDue: this.principalDue,
    interestDue: this.interestDue,
    totalDue: this.totalDue,
    amountPaid: this.amountPaid,
    remainingAmount: this.remainingAmount,
    installmentStatus: this.installmentStatus,
    paidAt: this.paidAt ? this.paidAt.toISOString() : undefined,
    daysOverdue: daysOverdue > 0 ? daysOverdue : undefined,
    waiverReason: this.waiverReason,
    waivedBy: this.waivedBy ? { id: this.waivedBy.toString(), name: 'Admin' } : undefined,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const Installment: Model<IInstallment> =
  mongoose.models.Installment || mongoose.model<IInstallment>('Installment', installmentSchema);
