import { createApp } from './app.js';
import { config } from './config/env.js';
import { dbConnection } from './database/connection.js';
import { logger } from './utils/logger.js';
import type { Server } from 'http';

async function bootstrap(): Promise<void> {
  const app = createApp();
  let server: Server;

  try {
    // Attempt database connection (does not crash app immediately if DB is temporarily unreachable in dev)
    try {
      await dbConnection.connect(config.MONGODB_URI);
      logger.info('Database connection established during bootstrap');
    } catch (dbError) {
      logger.warn(
        'Database connection failed during startup. Server will start in degraded mode. Reconnection attempts will continue.',
        { error: dbError instanceof Error ? dbError.message : String(dbError) },
      );
    }

    server = app.listen(config.PORT, () => {
      logger.info(`AutoDesk DMS API running on port ${config.PORT}`, {
        environment: config.NODE_ENV,
        prefix: config.API_PREFIX,
        port: config.PORT,
      });
      // eslint-disable-next-line no-console
      console.log(
        `\n🚀 [AutoDesk DMS API - Sultanpur Branch] Ready on http://localhost:${config.PORT}`,
      );
      // eslint-disable-next-line no-console
      console.log(`📡 Health Check: http://localhost:${config.PORT}/health\n`);
    });

    // Graceful shutdown handlers
    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Initiating graceful shutdown...`);
      server.close(async () => {
        logger.info('HTTP server closed');
        try {
          await dbConnection.disconnect();
          logger.info('Database disconnected cleanly');
          process.exit(0);
        } catch (err) {
          logger.error('Error during shutdown database disconnect', {
            error: err instanceof Error ? err.message : String(err),
          });
          process.exit(1);
        }
      });

      // Force exit after 10 seconds if graceful shutdown hangs
      setTimeout(() => {
        logger.error('Forced shutdown due to timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    logger.error('Fatal bootstrap failure', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }
}

bootstrap();
