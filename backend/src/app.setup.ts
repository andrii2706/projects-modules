/**
 * The API application with everything it needs around it (prefix, security middleware, validation, filters) —
 * one place for both ways it runs: a server of its own (main.ts: Docker, Cloud Run, locally) and a Vercel
 * Function (vercel.ts).
 */
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { DbExceptionFilter } from './common/filters/db-exception.filter.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { csrfGuard, noStore } from './common/middleware/security.middleware.js';
import { validationExceptionFactory } from './common/validators/validation.js';
import type { AppEnv } from './shared/interfaces/config.interface.js';
import { type AppLogger, requestLogger } from './platform/logging/index.js';

export async function createApp(env: AppEnv, logger: AppLogger): Promise<NestExpressApplication> {
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger });
  app.disable('x-powered-by');
  if (env.trustProxyHops > 0) app.set('trust proxy', env.trustProxyHops);
  // the nginx of the module (or the Vercel Function) sends /projects/api/… here as /api/…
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
  return app;
}
