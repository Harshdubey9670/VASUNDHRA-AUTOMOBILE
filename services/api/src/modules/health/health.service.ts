import { dbConnection } from '../../database/connection.js';
import { storageService } from '../../storage/s3Storage.js';
import { schedulerService } from '../../services/scheduler.service.js';
import { EmailService } from '../../services/email.service.js';
import { config } from '../../config/env.js';
import { maskSensitiveString } from '../../utils/logger.js';
import type { HealthCheckResponse } from '@autodesk/shared-types';

export class HealthService {
  private startTime = Date.now();

  public async getLiveness(): Promise<{ status: 'ok'; uptimeSeconds: number; timestamp: string }> {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  public async getReadiness(): Promise<{
    ready: boolean;
    database: {
      status: string;
      responseTimeMs?: number;
      transactionsSupported?: boolean;
      error?: string;
    };
    storage: { status: string; provider: string; error?: string };
    scheduler: {
      enabled: boolean;
      initialized: boolean;
      status: 'running' | 'disabled' | 'stopped' | 'error';
      timezone: string;
    };
    email: {
      provider: 'smtp' | 'ses' | 'test';
      status: 'ready' | 'not_configured' | 'error';
    };
  }> {
    const dbHealth = await dbConnection.getHealth();
    const storageRaw = await storageService.checkHealth();
    const schedulerStatus = schedulerService.getStatus();
    const emailConfig = EmailService.validateConfiguration();

    const isDbReady = dbHealth.state === 'connected' && !dbHealth.error;
    const isTxReady = config.NODE_ENV !== 'production' || Boolean(dbHealth.transactionsSupported);
    const isSchedulerReady =
      config.NODE_ENV !== 'production' ||
      !schedulerStatus.enabled ||
      schedulerStatus.status === 'running';
    const isEmailReady =
      config.NODE_ENV !== 'production' || (emailConfig.valid && emailConfig.configured);
    const isStorageReady = config.NODE_ENV !== 'production' || storageRaw.status === 'ready';

    const ready = isDbReady && isTxReady && isSchedulerReady && isEmailReady && isStorageReady;

    return {
      ready,
      database: {
        status: dbHealth.state,
        responseTimeMs: dbHealth.responseTimeMs,
        transactionsSupported: dbHealth.transactionsSupported,
        ...(dbHealth.error ? { error: maskSensitiveString(dbHealth.error) } : {}),
      },
      storage: {
        status: storageRaw.status,
        provider: storageRaw.provider,
        ...(storageRaw.error ? { error: maskSensitiveString(storageRaw.error) } : {}),
      },
      scheduler: {
        enabled: schedulerStatus.enabled,
        initialized: schedulerStatus.initialized,
        status: schedulerStatus.status,
        timezone: schedulerStatus.timezone,
      },
      email: {
        provider: emailConfig.provider,
        status: !emailConfig.valid ? 'error' : emailConfig.configured ? 'ready' : 'not_configured',
      },
    };
  }

  public async getFullHealth(): Promise<HealthCheckResponse> {
    const readiness = await this.getReadiness();
    const dbStatus = readiness.database
      .status as HealthCheckResponse['checks']['database']['status'];

    const overallStatus: HealthCheckResponse['status'] = readiness.ready
      ? 'ok'
      : dbStatus === 'connecting'
        ? 'degraded'
        : 'error';

    return {
      status: overallStatus,
      service: 'AutoDesk DMS API - Sultanpur Branch',
      version: '0.1.0',
      environment: config.NODE_ENV,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: dbStatus,
          responseTimeMs: readiness.database.responseTimeMs,
          transactionsSupported: readiness.database.transactionsSupported,
          error: readiness.database.error,
        },
        storage: {
          status: readiness.storage.status as 'ready' | 'not_configured' | 'error',
          provider: readiness.storage.provider,
          error: readiness.storage.error,
        },
        scheduler: readiness.scheduler,
        email: readiness.email,
      },
    };
  }
}

export const healthService = new HealthService();
