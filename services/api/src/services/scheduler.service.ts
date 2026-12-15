import os from 'node:os';
import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { SchedulerLock, type SchedulerJobName } from '../models/schedulerLock.model.js';
import { SchedulerExecution } from '../models/schedulerExecution.model.js';
import { InstallmentSchedulerService } from '../modules/finance/installmentScheduler.service.js';
import { SalesService } from '../modules/sales/sales.service.js';
import { logger, maskSensitiveString } from '../utils/logger.js';

export interface SchedulerOptions {
  instanceId?: string;
  enabled?: boolean;
  timezone?: string;
  overdueIntervalMs?: number;
  reservationIntervalMs?: number;
  lockTtlMs?: number;
  maxRetries?: number;
  overdueRunner?: () => Promise<Record<string, unknown>>;
  reservationRunner?: () => Promise<Record<string, unknown>>;
}

export interface JobRunOutcome {
  jobName: SchedulerJobName;
  executed: boolean;
  reason?: 'LOCK_HELD_BY_OTHER_INSTANCE' | 'OVERLAP_GUARD' | 'SHUTTING_DOWN';
  status?: 'SUCCESS' | 'FAILED';
  executionId?: string;
  attemptCount?: number;
  resultSummary?: Record<string, unknown>;
  errorSummary?: string;
}

export interface SchedulerStatusSnapshot {
  enabled: boolean;
  initialized: boolean;
  status: 'running' | 'disabled' | 'stopped' | 'error';
  timezone: string;
  instanceId: string;
  activeJobs: SchedulerJobName[];
  lastError?: string;
}

export class SchedulerCoordinator {
  public readonly instanceId: string;
  private readonly enabled: boolean;
  private readonly timezone: string;
  private readonly overdueIntervalMs: number;
  private readonly reservationIntervalMs: number;
  private readonly lockTtlMs: number;
  private readonly maxRetries: number;
  private readonly overdueRunner: () => Promise<Record<string, unknown>>;
  private readonly reservationRunner: () => Promise<Record<string, unknown>>;

  private timers: NodeJS.Timeout[] = [];
  private activeRuns = new Map<SchedulerJobName, Promise<JobRunOutcome>>();
  private initialized = false;
  private shuttingDown = false;
  private initError: string | undefined;

  constructor(options: SchedulerOptions = {}) {
    this.instanceId =
      options.instanceId ||
      `${os.hostname()}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    this.enabled = options.enabled ?? config.SCHEDULER_ENABLED;
    this.timezone = options.timezone ?? config.SCHEDULER_TIMEZONE ?? 'Asia/Kolkata';
    this.overdueIntervalMs = options.overdueIntervalMs ?? config.SCHEDULER_OVERDUE_INTERVAL_MS;
    this.reservationIntervalMs =
      options.reservationIntervalMs ?? config.SCHEDULER_RESERVATION_INTERVAL_MS;
    this.lockTtlMs = options.lockTtlMs ?? config.SCHEDULER_LOCK_TTL_MS;
    this.maxRetries = options.maxRetries ?? config.SCHEDULER_MAX_RETRIES;

    this.overdueRunner =
      options.overdueRunner ||
      (async () => await InstallmentSchedulerService.checkAndMarkOverdueInstallments());
    this.reservationRunner =
      options.reservationRunner ||
      (async () => await SalesService.checkAndReleaseExpiredReservations());
  }

  public start(): void {
    this.shuttingDown = false;
    this.initError = undefined;

    if (!this.enabled) {
      this.initialized = false;
      logger.warn('Background scheduler is disabled by configuration (SCHEDULER_ENABLED=false)', {
        timezone: this.timezone,
        instanceId: this.instanceId,
      });
      return;
    }

    if (this.initialized) {
      return;
    }

    try {
      // Validate configured timezone strictly
      new Intl.DateTimeFormat('en-US', { timeZone: this.timezone });

      const overdueTimer = setInterval(() => {
        void this.runJob('OVERDUE_INSTALLMENTS_SWEEP');
      }, this.overdueIntervalMs);
      overdueTimer.unref();

      const reservationTimer = setInterval(() => {
        void this.runJob('EXPIRED_RESERVATIONS_SWEEP');
      }, this.reservationIntervalMs);
      reservationTimer.unref();

      this.timers.push(overdueTimer, reservationTimer);
      this.initialized = true;

      logger.info('Automated background scheduler initialized', {
        instanceId: this.instanceId,
        timezone: this.timezone,
        overdueIntervalMs: this.overdueIntervalMs,
        reservationIntervalMs: this.reservationIntervalMs,
        lockTtlMs: this.lockTtlMs,
      });
    } catch (err) {
      this.initialized = false;
      this.initError = maskSensitiveString(err instanceof Error ? err.message : String(err));
      logger.error('Failed to initialize automated background scheduler', {
        error: this.initError,
      });
      throw err;
    }
  }

  public async stop(): Promise<void> {
    this.shuttingDown = true;

    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];

    if (this.activeRuns.size > 0) {
      logger.info('Waiting for active scheduler jobs to finish before shutdown...', {
        activeJobs: Array.from(this.activeRuns.keys()),
      });
      await Promise.allSettled(Array.from(this.activeRuns.values()));
    }

    this.initialized = false;
    logger.info('Background scheduler stopped cleanly', { instanceId: this.instanceId });
  }

  public getStatus(): SchedulerStatusSnapshot {
    let status: SchedulerStatusSnapshot['status'] = 'stopped';
    if (!this.enabled) {
      status = 'disabled';
    } else if (this.initError) {
      status = 'error';
    } else if (this.initialized && !this.shuttingDown) {
      status = 'running';
    }

    return {
      enabled: this.enabled,
      initialized: this.initialized,
      status,
      timezone: this.timezone,
      instanceId: this.instanceId,
      activeJobs: Array.from(this.activeRuns.keys()),
      ...(this.initError ? { lastError: this.initError } : {}),
    };
  }

  /**
   * Atomically acquires or recovers a distributed MongoDB lock for the given job.
   * Returns true if and only if this instance holds the valid lease.
   */
  public async tryAcquireLock(jobName: SchedulerJobName, now: Date = new Date()): Promise<boolean> {
    const lockedUntil = new Date(now.getTime() + this.lockTtlMs);

    try {
      const lock = await SchedulerLock.findOneAndUpdate(
        {
          _id: jobName,
          $or: [{ lockedUntil: { $lte: now } }, { ownerInstanceId: this.instanceId }],
        },
        {
          $set: {
            ownerInstanceId: this.instanceId,
            acquiredAt: now,
            lockedUntil,
          },
        },
        {
          upsert: true,
          new: true,
        },
      );

      return Boolean(lock && lock.ownerInstanceId === this.instanceId);
    } catch (err: unknown) {
      const isDuplicateKey =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: number }).code === 11000;

      if (isDuplicateKey) {
        // Another instance currently holds an active non-expired lease
        return false;
      }
      throw err;
    }
  }

  public async releaseLock(jobName: SchedulerJobName): Promise<void> {
    await SchedulerLock.deleteOne({
      _id: jobName,
      ownerInstanceId: this.instanceId,
    });
  }

  public async runJob(jobName: SchedulerJobName): Promise<JobRunOutcome> {
    if (this.shuttingDown) {
      return {
        jobName,
        executed: false,
        reason: 'SHUTTING_DOWN',
      };
    }

    if (this.activeRuns.has(jobName)) {
      return {
        jobName,
        executed: false,
        reason: 'OVERLAP_GUARD',
      };
    }

    const promise = this.executeLockedWithRetries(jobName).finally(() => {
      this.activeRuns.delete(jobName);
    });

    this.activeRuns.set(jobName, promise);
    return promise;
  }

  private async executeLockedWithRetries(jobName: SchedulerJobName): Promise<JobRunOutcome> {
    let lockAcquired = false;
    try {
      lockAcquired = await this.tryAcquireLock(jobName);
    } catch (lockErr) {
      const msg = maskSensitiveString(lockErr instanceof Error ? lockErr.message : String(lockErr));
      logger.error(`Scheduler failed acquiring distributed lock for ${jobName}`, {
        instanceId: this.instanceId,
        error: msg,
      });
      return {
        jobName,
        executed: false,
        status: 'FAILED',
        errorSummary: msg,
      };
    }

    if (!lockAcquired) {
      return {
        jobName,
        executed: false,
        reason: 'LOCK_HELD_BY_OTHER_INSTANCE',
      };
    }

    const startedAt = new Date();
    const execution = await SchedulerExecution.create({
      jobName,
      instanceId: this.instanceId,
      timezone: this.timezone,
      startedAt,
      status: 'RUNNING',
      attemptCount: 1,
    });

    let lastError: unknown;
    let attempts = 0;

    try {
      for (let attempt = 1; attempt <= this.maxRetries + 1; attempt++) {
        if (this.shuttingDown && attempt > 1) {
          break;
        }
        attempts = attempt;
        try {
          const resultSummary =
            jobName === 'OVERDUE_INSTALLMENTS_SWEEP'
              ? await this.overdueRunner()
              : await this.reservationRunner();

          const completedAt = new Date();
          execution.status = 'SUCCESS';
          execution.completedAt = completedAt;
          execution.durationMs = Math.max(0, completedAt.getTime() - startedAt.getTime());
          execution.attemptCount = attempts;
          execution.resultSummary = resultSummary;
          await execution.save();

          return {
            jobName,
            executed: true,
            status: 'SUCCESS',
            executionId: execution._id.toString(),
            attemptCount: attempts,
            resultSummary,
          };
        } catch (err) {
          lastError = err;
          if (attempt <= this.maxRetries && !this.shuttingDown) {
            await new Promise((resolve) => setTimeout(resolve, Math.min(200 * attempt, 1000)));
          }
        }
      }

      const completedAt = new Date();
      const errorSummary = maskSensitiveString(
        lastError instanceof Error ? lastError.message : String(lastError || 'Unknown job failure'),
      );

      execution.status = 'FAILED';
      execution.completedAt = completedAt;
      execution.durationMs = Math.max(0, completedAt.getTime() - startedAt.getTime());
      execution.attemptCount = Math.max(1, attempts);
      execution.errorSummary = errorSummary;
      await execution.save();

      logger.error(`Scheduler job ${jobName} failed after ${attempts} attempt(s)`, {
        instanceId: this.instanceId,
        timezone: this.timezone,
        error: errorSummary,
      });

      return {
        jobName,
        executed: true,
        status: 'FAILED',
        executionId: execution._id.toString(),
        attemptCount: attempts,
        errorSummary,
      };
    } finally {
      try {
        await this.releaseLock(jobName);
      } catch (releaseErr) {
        logger.warn(`Failed releasing scheduler lock for ${jobName}`, {
          instanceId: this.instanceId,
          error:
            releaseErr instanceof Error ? maskSensitiveString(releaseErr.message) : 'Release error',
        });
      }
    }
  }
}

export const schedulerService = new SchedulerCoordinator();
