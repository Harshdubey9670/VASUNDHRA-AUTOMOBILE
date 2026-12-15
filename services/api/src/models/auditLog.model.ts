import mongoose, { Document, Model, Schema } from 'mongoose';
import type { AuditAction, AuditResultStatus } from '@autodesk/shared-types';

export interface IAuditLog extends Document {
  action: AuditAction;
  status: AuditResultStatus;
  performedByUserId: string;
  targetEntity: string;
  targetEntityId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    action: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['SUCCESS', 'FAILURE'],
      default: 'SUCCESS',
      index: true,
    },
    performedByUserId: {
      type: String,
      required: true,
      index: true,
    },
    targetEntity: {
      type: String,
      required: true,
      index: true,
    },
    targetEntityId: {
      type: String,
      required: true,
      index: true,
    },
    ipAddress: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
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

auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ performedByUserId: 1, timestamp: -1 });
auditLogSchema.index({ targetEntity: 1, targetEntityId: 1, timestamp: -1 });
auditLogSchema.index({ status: 1, timestamp: -1 });

// Enforce append-only immutability on individual audit documents and update operations
auditLogSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'replaceOne'],
  function () {
    throw new Error('Security audit logs are append-only and cannot be modified or deleted.');
  },
);

export const AuditLog: Model<IAuditLog> =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
