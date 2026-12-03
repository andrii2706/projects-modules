/**
 * The entry of the Vercel Function (stage on Vercel, see scripts/vercel-build.mjs of the repository): one Nest
 * application per warm instance. The first request after a cold start waits for it (and for the migrations).
 * Docker, Cloud Run and local runs use main.ts instead.
 */
import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { createApp } from './app.setup.js';
import { applyVercelDefaults, toApiRequest } from './common/utils/vercel.utils.js';
import { loadEnv } from './config/env.js';
import { AppLogger, loggingOptions } from './platform/logging/index.js';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

let ready: Promise<Handler> | null = null;

async function start(): Promise<Handler> {
  applyVercelDefaults(process.env);
  const logger = new AppLogger(loggingOptions('projects-api'));
  Logger.overrideLogger(logger);
  const env = loadEnv();
  const app = await createApp(env, logger);
  await app.init();
  return app.getHttpAdapter().getInstance() as Handler;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: Handler;
  try {
    app = await (ready ??= start().catch((err: unknown) => {
      ready = null; // the next request tries again (the database may have woken up)
      throw err;
    }));
  } catch (err) {
    // the reason (a missing setting, the database) — in the log only; the answer says nothing about the server
    Logger.error('The API did not start', err instanceof Error ? err : new Error(String(err)), 'Vercel');
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify({ message: 'Сервіс тимчасово недоступний. Спробуйте за хвилину.' }));
    return;
  }
  toApiRequest(req, process.env);
  app(req, res);
}
