import { startApplication } from './bootstrap.js';
import { logger, maskSensitiveString } from './utils/logger.js';

async function main(): Promise<void> {
  try {
    const { shutdown } = await startApplication();

    const handleSignal = (signal: string) => {
      const forceTimer = setTimeout(() => {
        logger.error('Forced shutdown due to timeout');
        process.exit(1);
      }, 10000);
      forceTimer.unref();

      shutdown(signal)
        .then(() => {
          clearTimeout(forceTimer);
          process.exit(0);
        })
        .catch((err) => {
          clearTimeout(forceTimer);
          logger.error('Error during graceful shutdown', {
            error: maskSensitiveString(err instanceof Error ? err.message : String(err)),
          });
          process.exit(1);
        });
    };

    process.on('SIGTERM', () => handleSignal('SIGTERM'));
    process.on('SIGINT', () => handleSignal('SIGINT'));
  } catch (error) {
    logger.error('Fatal bootstrap failure', {
      error: maskSensitiveString(error instanceof Error ? error.message : String(error)),
    });
    process.exit(1);
  }
}

void main();
