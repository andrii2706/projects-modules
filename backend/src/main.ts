import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './app.setup.js';
import { loadEnv } from './config/env.js';
import { databaseLabel, ensureDatabase } from './database/utils/database.utils.js';
import { AppLogger, logProcessFailures, loggingOptions } from './platform/logging/index.js';

async function bootstrap() {
  // the log first: JSON lines for Cloud Logging in production, readable ones locally; no personal data in either
  const logger = new AppLogger(loggingOptions('projects-api'));
  // the static Logger too (the configuration warnings come before Nest starts)
  Logger.overrideLogger(logger);
  logProcessFailures(logger);
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    logger.fatal((err as Error).message, 'Config');
    process.exit(1);
  }
  // locally the database is created on a fresh PostgreSQL; before the module that connects to it
  if (!env.isProduction) await ensureDatabase(env.databaseUrl).catch(() => undefined);
  const app = await createApp(env, logger);
  app.enableShutdownHooks();
  await app.listen(env.port);
  Logger.log(`API (projects-api) listening on port ${env.port}`, 'Bootstrap');
  Logger.log(`Database: ${databaseLabel(env.databaseUrl)}`, 'Bootstrap');
}

void bootstrap();
