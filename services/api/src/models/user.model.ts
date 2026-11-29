import mongoose, { Document, Model, Schema } from 'mongoose';
import type { UserRole, UserStatus, UserSummary } from '@autodesk/shared-types';

export interface IUser extends Document {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  failedLoginAttempts: number;
  lockUntil?: Date;
  passwordChangedAt?: Date;
  lastLoginAt?: Date;
  createdBy?: mongoose.Types.ObjectId;
  branch: string;
  createdAt: Date;
  updatedAt: Date;

  isLocked(): boolean;
  incrementFailedAttempts(): Promise<void>;
  resetFailedAttempts(): Promise<void>;
  toSummary(): UserSummary;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false, // Hidden by default from queries
    },
    role: {
      type: String,
      enum: ['ADMIN', 'MANAGER', 'STAFF'],
      default: 'STAFF',
      index: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'LOCKED'],
      default: 'ACTIVE',
      index: true,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
    },
    passwordChangedAt: {
      type: Date,
    },
    lastLoginAt: {
      type: Date,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    branch: {
      type: String,
      default: 'Sultanpur Central',
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.methods.isLocked = function (this: IUser): boolean {
  if (this.status === 'LOCKED') return true;
  if (!this.lockUntil) return false;
  return this.lockUntil.getTime() > Date.now();
};

userSchema.methods.incrementFailedAttempts = async function (this: IUser): Promise<void> {
  const attempts = (this.failedLoginAttempts || 0) + 1;
  const updates: mongoose.UpdateQuery<IUser> = { failedLoginAttempts: attempts };

  // Progressive lockout:
  // 5 attempts = 15 minutes lockout
  // 10+ attempts = 2 hours lockout + LOCKED status
  if (attempts >= 10) {
    updates.lockUntil = new Date(Date.now() + 2 * 60 * 60 * 1000);
    updates.status = 'LOCKED';
  } else if (attempts >= 5) {
    updates.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
  }

  await this.updateOne(updates);
};

userSchema.methods.resetFailedAttempts = async function (this: IUser): Promise<void> {
  if (this.failedLoginAttempts === 0 && !this.lockUntil) return;
  await this.updateOne({
    $set: { failedLoginAttempts: 0 },
    $unset: { lockUntil: 1 },
  });
};

userSchema.methods.toSummary = function (this: IUser): UserSummary {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    status: this.status,
    branch: this.branch,
    lastLoginAt: this.lastLoginAt ? this.lastLoginAt.toISOString() : undefined,
    passwordChangedAt: this.passwordChangedAt ? this.passwordChangedAt.toISOString() : undefined,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', userSchema);
