import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { DbExceptionFilter } from './common/filters/db-exception.filter.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { csrfGuard, noStore } from './common/middleware/security.middleware.js';
import { validationExceptionFactory } from './common/validators/validation.js';
import { loadEnv } from './config/env.js';
import { databaseLabel, ensureDatabase } from './database/utils/database.utils.js';
import { AppLogger, logProcessFailures, loggingOptions, requestLogger } from './platform/logging/index.js';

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
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger });
  app.disable('x-powered-by');
  if (env.trustProxyHops > 0) app.set('trust proxy', env.trustProxyHops);
  // the nginx of the module sends /projects/api/… here as /api/…
  app.setGlobalPrefix('api');
  // one line per request (method, route template, status, time) — first, so it sees every answer
  app.use(requestLogger(logger));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
  app.use(cookieParser());
  app.use('/api', noStore);
  app.use('/api', csrfGuard(env.appOrigins));
  app.useBodyParser('json', { limit: '1mb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter(), new DbExceptionFilter());
  app.enableShutdownHooks();
  await app.listen(env.port);
  Logger.log(`API (projects-api) listening on port ${env.port}`, 'Bootstrap');
  Logger.log(`Database: ${databaseLabel(env.databaseUrl)}`, 'Bootstrap');
}

void bootstrap();
