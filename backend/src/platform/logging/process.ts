import type { AppLogger } from './app-logger.js';

/**
 * A promise nobody waited for, or an exception nobody caught, is written to the log as CRITICAL with its stack
 * (by default Node prints it to stderr in a form Cloud Logging cannot read). An uncaught exception still ends the
 * process — its state is unknown; Cloud Run starts a new one.
 */
export function logProcessFailures(logger: AppLogger) {
  process.on('unhandledRejection', (reason) => {
    logger.fatal(
      'Unhandled promise rejection',
      reason instanceof Error ? reason : new Error(String(reason)),
      'Process',
    );
  });
  process.on('uncaughtException', (error) => {
    logger.fatal('Uncaught exception — the process exits', error, 'Process');
    process.exitCode = 1;
    setTimeout(() => process.exit(1), 100).unref();
  });
}
