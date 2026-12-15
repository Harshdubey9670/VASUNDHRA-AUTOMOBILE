import mongoose, { Document, Model, Schema } from 'mongoose';
import type { SessionSummary } from '@autodesk/shared-types';

export interface ISession extends Document {
  userId: mongoose.Types.ObjectId;
  tokenFamilyId: string;
  refreshTokenHash: string;
  userAgent?: string;
  ipAddress?: string;
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;

  isRevoked(): boolean;
  isExpired(): boolean;
  toSummary(currentFamilyId?: string): SessionSummary;
}

const sessionSchema = new Schema<ISession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenFamilyId: {
      type: String,
      required: true,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },
    ipAddress: {
      type: String,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// TTL index to automatically purge expired sessions after 60 days
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });
// Fast lookup index for authenticate() immediate session revocation check
sessionSchema.index({ userId: 1, tokenFamilyId: 1, revokedAt: 1, expiresAt: 1 });

sessionSchema.methods.isRevoked = function (this: ISession): boolean {
  return Boolean(this.revokedAt);
};

sessionSchema.methods.isExpired = function (this: ISession): boolean {
  return this.expiresAt.getTime() <= Date.now();
};

sessionSchema.methods.toSummary = function (
  this: ISession,
  currentFamilyId?: string,
): SessionSummary {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    tokenFamilyId: this.tokenFamilyId,
    userAgent: this.userAgent,
    ipAddress: this.ipAddress,
    createdAt: this.createdAt.toISOString(),
    expiresAt: this.expiresAt.toISOString(),
    isCurrent: Boolean(currentFamilyId && this.tokenFamilyId === currentFamilyId),
  };
};

export const Session: Model<ISession> =
  mongoose.models.Session || mongoose.model<ISession>('Session', sessionSchema);
