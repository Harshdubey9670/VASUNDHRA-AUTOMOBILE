import type { Server } from 'node:http';
import type { Express } from 'express';
import { createApp } from './app.js';
import { config, resolveActiveMongoUri } from './config/env.js';
import { dbConnection } from './database/connection.js';
import { storageService } from './storage/s3Storage.js';
import { EmailService } from './services/email.service.js';
import { schedulerService, type SchedulerCoordinator } from './services/scheduler.service.js';
import { TaxService } from './modules/sales/tax.service.js';
import { logger, maskSensitiveString } from './utils/logger.js';

export interface BootstrapDependencies {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  mongodbUri: string;
  createAppFn: () => Express;
  listenFn?: (app: Express, port: number) => Promise<Server>;
  db: {
    connect: (uri: string) => Promise<void>;
    disconnect: () => Promise<void>;
    verifyReplicaSetSupport: () => Promise<{
      supported: boolean;
      replicaSet?: string;
      topology: string;
    }>;
  };
  storage: {
    validateConfiguration: typeof storageService.validateConfiguration;
    checkHealth: typeof storageService.checkHealth;
  };
  email: {
    validateConfiguration: typeof EmailService.validateConfiguration;
  };
  scheduler: Pick<SchedulerCoordinator, 'start' | 'stop' | 'getStatus'>;
}

export interface RunningApplication {
  server: Server;
  shutdown: (signal?: string) => Promise<void>;
}

function defaultListen(app: Express, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => resolve(server));
    server.once('error', reject);
  });
}

function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export async function startApplication(
  overrides: Partial<BootstrapDependencies> = {},
): Promise<RunningApplication> {
  const deps: BootstrapDependencies = {
    nodeEnv: overrides.nodeEnv ?? config.NODE_ENV,
    port: overrides.port ?? config.PORT,
    mongodbUri: overrides.mongodbUri ?? resolveActiveMongoUri(config),
    createAppFn: overrides.createAppFn ?? createApp,
    listenFn: overrides.listenFn ?? defaultListen,
    db: overrides.db ?? dbConnection,
    storage: overrides.storage ?? storageService,
    email: overrides.email ?? EmailService,
    scheduler: overrides.scheduler ?? schedulerService,
  };

  const isProd = deps.nodeEnv === 'production';

  // 1. Validate storage configuration on startup
  const storageValidation = deps.storage.validateConfiguration();
  for (const warning of storageValidation.warnings) {
    logger.warn(`[Storage Config Warning] ${warning}`);
  }
  if (!storageValidation.valid) {
    for (const errMsg of storageValidation.errors) {
      logger.error(`[Storage Config Error] ${errMsg}`);
    }
    if (isProd) {
      throw new Error(`Invalid storage configuration: ${storageValidation.errors.join(' ')}`);
    }
  } else if (storageValidation.configured && deps.nodeEnv !== 'test') {
    const storageHealth = await deps.storage.checkHealth();
    if (storageHealth.status === 'ready') {
      logger.info('Private S3-compatible document storage verified ready', {
        provider: storageHealth.provider,
        encryptionMode: storageHealth.encryptionMode,
      });
    } else {
      logger.warn('Private S3-compatible document storage health check reported issue', {
        provider: storageHealth.provider,
        status: storageHealth.status,
        error: storageHealth.error,
      });
    }
  }

  // 2. Validate email provider configuration on startup
  const emailValidation = deps.email.validateConfiguration();
  for (const warning of emailValidation.warnings) {
    logger.warn(`[Email Config Warning] ${warning}`);
  }
  if (!emailValidation.valid) {
    for (const errMsg of emailValidation.errors) {
      logger.error(`[Email Config Error] ${errMsg}`);
    }
    if (isProd) {
      throw new Error(`Invalid email configuration: ${emailValidation.errors.join(' ')}`);
    }
  }

  // 3. Warn clearly if production dealership legal / GST details still use defaults
  if (isProd && !TaxService.isDealershipLegalConfigured()) {
    logger.warn(
      'Dealership legal name, address, or GSTIN is missing or using placeholder defaults. Live GST invoice creation will fail until configured.',
    );
  }

  // 4. Establish and verify MongoDB connection BEFORE opening the HTTP listener
  try {
    await deps.db.connect(deps.mongodbUri);
    logger.info('Database connection established during bootstrap');
  } catch (dbError) {
    const safeMessage = maskSensitiveString(
      dbError instanceof Error ? dbError.message : String(dbError),
    );
    if (isProd) {
      logger.error('Production database connection failed during startup. Aborting boot.', {
        error: safeMessage,
      });
      throw new Error(`Production startup aborted: MongoDB connection failed (${safeMessage})`);
    }
    logger.warn(
      'Database connection failed during startup. Server starting in degraded development mode.',
      { error: safeMessage },
    );
  }

  // 5. Enforce replica-set / mongos transaction support in production before binding port
  if (isProd) {
    const txCheck = await deps.db.verifyReplicaSetSupport();
    if (!txCheck.supported) {
      await deps.db.disconnect().catch(() => {});
      throw new Error(
        `Production startup aborted: MongoDB multi-document transactions require a replica set or mongos (detected topology: ${txCheck.topology}).`,
      );
    }
  }

  // 6. Initialize automated scheduler
  deps.scheduler.start();

  // 7. Create Express app and start HTTP server only after dependencies are ready
  const app = deps.createAppFn();
  const listen = deps.listenFn ?? defaultListen;
  const server = await listen(app, deps.port);

  logger.info(`AutoDesk DMS API running on port ${deps.port}`, {
    environment: deps.nodeEnv,
    prefix: config.API_PREFIX,
    port: deps.port,
  });

  if (deps.nodeEnv !== 'test') {
    // eslint-disable-next-line no-console
    console.log(
      `\n🚀 [AutoDesk DMS API - Sultanpur Branch] Ready on http://localhost:${deps.port}`,
    );
    // eslint-disable-next-line no-console
    console.log(`📡 Health Check: http://localhost:${deps.port}/health\n`);
  }

  let shuttingDownPromise: Promise<void> | null = null;
  const shutdown = async (signal = 'MANUAL'): Promise<void> => {
    if (shuttingDownPromise) {
      return shuttingDownPromise;
    }

    shuttingDownPromise = (async () => {
      logger.info(`Received ${signal}. Initiating graceful shutdown...`);
      await deps.scheduler.stop();
      await closeHttpServer(server);
      logger.info('HTTP server closed');
      await deps.db.disconnect();
      logger.info('Database disconnected cleanly');
    })();

    return shuttingDownPromise;
  };

  return { server, shutdown };
}
