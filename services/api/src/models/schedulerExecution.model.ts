import mongoose, { Document, Schema, type Model } from 'mongoose';
import type { SchedulerJobName } from './schedulerLock.model.js';

export type SchedulerExecutionStatus = 'RUNNING' | 'SUCCESS' | 'FAILED';

export interface ISchedulerExecution extends Document {
  jobName: SchedulerJobName;
  instanceId: string;
  timezone: string;
  startedAt: Date;
  completedAt?: Date;
  durationMs?: number;
  status: SchedulerExecutionStatus;
  attemptCount: number;
  resultSummary?: Record<string, unknown>;
  errorSummary?: string;
}

const schedulerExecutionSchema = new Schema<ISchedulerExecution>(
  {
    jobName: {
      type: String,
      enum: ['OVERDUE_INSTALLMENTS_SWEEP', 'EXPIRED_RESERVATIONS_SWEEP'],
      required: true,
      index: true,
    },
    instanceId: {
      type: String,
      required: true,
      index: true,
    },
    timezone: {
      type: String,
      required: true,
      default: 'Asia/Kolkata',
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    completedAt: {
      type: Date,
    },
    durationMs: {
      type: Number,
      min: 0,
    },
    status: {
      type: String,
      enum: ['RUNNING', 'SUCCESS', 'FAILED'],
      required: true,
      default: 'RUNNING',
      index: true,
    },
    attemptCount: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    resultSummary: {
      type: Schema.Types.Mixed,
    },
    errorSummary: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

schedulerExecutionSchema.index({ jobName: 1, startedAt: -1 });
schedulerExecutionSchema.index({ status: 1, startedAt: -1 });

export const SchedulerExecution: Model<ISchedulerExecution> =
  mongoose.models.SchedulerExecution ||
  mongoose.model<ISchedulerExecution>('SchedulerExecution', schedulerExecutionSchema);
