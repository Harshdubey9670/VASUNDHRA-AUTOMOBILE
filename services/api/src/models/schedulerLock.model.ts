import mongoose, { Schema, type Model } from 'mongoose';

export type SchedulerJobName = 'OVERDUE_INSTALLMENTS_SWEEP' | 'EXPIRED_RESERVATIONS_SWEEP';

export interface ISchedulerLock {
  _id: SchedulerJobName | string;
  ownerInstanceId: string;
  acquiredAt: Date;
  lockedUntil: Date;
  updatedAt?: Date;
}

const schedulerLockSchema = new Schema<ISchedulerLock>(
  {
    _id: {
      type: String,
      required: true,
    },
    ownerInstanceId: {
      type: String,
      required: true,
      index: true,
    },
    acquiredAt: {
      type: Date,
      required: true,
    },
    lockedUntil: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    _id: false,
    timestamps: true,
    versionKey: false,
  },
);

export const SchedulerLock: Model<ISchedulerLock> =
  mongoose.models.SchedulerLock ||
  mongoose.model<ISchedulerLock>('SchedulerLock', schedulerLockSchema);
