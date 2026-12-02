import mongoose, { Schema, Document, Model } from 'mongoose';
import type { PaymentAllocationSummary } from '@autodesk/shared-types';

export interface IPaymentAllocation extends Document {
  paymentId: mongoose.Types.ObjectId;
  installmentId: mongoose.Types.ObjectId;
  installmentPlanId: mongoose.Types.ObjectId;
  allocatedAmount: number;
  allocationDate: Date;
  allocatedBy: mongoose.Types.ObjectId;
  createdAt: Date;

  toSummary(extra?: {
    installmentNumber?: number;
    allocatedByName?: string;
  }): PaymentAllocationSummary;
}

const paymentAllocationSchema = new Schema<IPaymentAllocation>(
  {
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      index: true,
    },
    installmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Installment',
      required: true,
      index: true,
    },
    installmentPlanId: {
      type: Schema.Types.ObjectId,
      ref: 'InstallmentPlan',
      required: true,
      index: true,
    },
    allocatedAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    allocationDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    allocatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

paymentAllocationSchema.index({ paymentId: 1, installmentId: 1 });

paymentAllocationSchema.methods.toSummary = function (
  this: IPaymentAllocation,
  extra?: { installmentNumber?: number; allocatedByName?: string },
): PaymentAllocationSummary {
  return {
    id: this._id.toString(),
    paymentId: this.paymentId.toString(),
    installmentId: this.installmentId.toString(),
    installmentNumber: extra?.installmentNumber || 0,
    allocatedAmount: this.allocatedAmount,
    allocationDate: this.allocationDate.toISOString(),
    allocatedBy: {
      id: this.allocatedBy.toString(),
      name: extra?.allocatedByName || 'Staff',
    },
  };
};

export const PaymentAllocation: Model<IPaymentAllocation> =
  mongoose.models.PaymentAllocation ||
  mongoose.model<IPaymentAllocation>('PaymentAllocation', paymentAllocationSchema);
