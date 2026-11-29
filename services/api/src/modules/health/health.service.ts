import { dbConnection } from '../../database/connection.js';
import { storageService } from '../../storage/s3Storage.js';
import { config } from '../../config/env.js';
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
    database: { status: string; responseTimeMs?: number; error?: string };
    storage: { status: string; provider: string; error?: string };
  }> {
    const dbHealth = await dbConnection.getHealth();
    const storageHealth = await storageService.checkHealth();

    const isDbReady = dbHealth.state === 'connected';
    // Storage can be ready or not_configured in dev mode, but ready check shows exact state
    const ready = isDbReady;

    return {
      ready,
      database: {
        status: dbHealth.state,
        responseTimeMs: dbHealth.responseTimeMs,
        error: dbHealth.error,
      },
      storage: storageHealth,
    };
  }

  public async getFullHealth(): Promise<HealthCheckResponse> {
    const dbHealth = await dbConnection.getHealth();
    const storageHealth = await storageService.checkHealth();

    const dbStatus = dbHealth.state;
    const overallStatus: HealthCheckResponse['status'] =
      dbStatus === 'connected' ? 'ok' : dbStatus === 'connecting' ? 'degraded' : 'error';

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
          responseTimeMs: dbHealth.responseTimeMs,
          error: dbHealth.error,
        },
        storage: storageHealth,
      },
    };
  }
}

export const healthService = new HealthService();
