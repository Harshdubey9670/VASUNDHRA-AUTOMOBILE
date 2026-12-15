import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IFinancialAudit extends Document {
  action: string;
  entityType: 'PAYMENT' | 'INSTALLMENT_PLAN' | 'INSTALLMENT' | 'SALE' | 'ADJUSTMENT';
  entityId: string;
  saleId?: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId;
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  reason?: string;
  performedBy: mongoose.Types.ObjectId;
  timestamp: Date;
}

const financialAuditSchema = new Schema<IFinancialAudit>(
  {
    action: {
      type: String,
      required: true,
      index: true,
    },
    entityType: {
      type: String,
      enum: ['PAYMENT', 'INSTALLMENT_PLAN', 'INSTALLMENT', 'SALE', 'ADJUSTMENT'],
      required: true,
      index: true,
    },
    entityId: {
      type: String,
      required: true,
      index: true,
    },
    saleId: {
      type: Schema.Types.ObjectId,
      ref: 'Sale',
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      index: true,
    },
    previousValues: {
      type: Schema.Types.Mixed,
    },
    newValues: {
      type: Schema.Types.Mixed,
    },
    reason: {
      type: String,
      trim: true,
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

financialAuditSchema.index({ timestamp: -1, action: 1 });
financialAuditSchema.index({ entityType: 1, entityId: 1, timestamp: -1 });
financialAuditSchema.index({ saleId: 1, timestamp: -1 });
financialAuditSchema.index({ customerId: 1, timestamp: -1 });
financialAuditSchema.index({ performedBy: 1, timestamp: -1 });

// Enforce append-only immutability on financial audit logs
financialAuditSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'replaceOne'],
  function () {
    throw new Error('Financial audit records are append-only and immutable.');
  },
);

export const FinancialAudit: Model<IFinancialAudit> =
  mongoose.models.FinancialAudit ||
  mongoose.model<IFinancialAudit>('FinancialAudit', financialAuditSchema);
