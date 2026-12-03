import { randomUUID } from 'node:crypto';
import type { LogLevel } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { AppLogger } from './app-logger.js';
import { safePath } from './redact.js';
import { parseTrace, requestContext } from './request-context.js';

export interface RequestLogOptions {
  /** Paths written at «debug» only (health checks of the platform every few seconds). */
  quiet?: RegExp;
}

const DEFAULT_QUIET = /\/(health|healthz|ready|live)$/;

/** The route of a request without values: the template of the matched route, or the path with values replaced. */
export function routeOf(req: Request): string {
  const route = (req as Request & { route?: { path?: unknown } }).route;
  // a catch-all (the «not found» route of Nest: /api*path) says nothing — the path without its values says more
  if (route && typeof route.path === 'string' && !route.path.includes('*')) return `${req.baseUrl ?? ''}${route.path}`;
  return safePath(req.originalUrl ?? req.url ?? '');
}

function levelOf(status: number): LogLevel {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'log';
}

/**
 * One line for every request of the API, written when the answer is sent: the method, the route (a template — never
 * the values in the path or the query), the status, how long it took and how much was sent. 5xx — an error, 4xx —
 * a warning. Every line written while the request is served carries its id (X-Request-Id, also in the answer) and
 * the trace of Cloud Run, so a 500 and its stack are found together. The body, the cookies, the IP are never logged.
 */
export function requestLogger(logger: AppLogger, options: RequestLogOptions = {}) {
  const quiet = options.quiet ?? DEFAULT_QUIET;
  return (req: Request, res: Response, next: NextFunction) => {
    const started = process.hrtime.bigint();
    const trace = parseTrace(req.headers['x-cloud-trace-context']);
    const requestId = trace?.traceId ?? randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const userId = () => {
      const user = (req as Request & { user?: { id?: unknown } }).user;
      return typeof user?.id === 'string' || typeof user?.id === 'number' ? String(user.id) : undefined;
    };
    let done = false;
    const finish = (aborted: boolean) => {
      if (done) return;
      done = true;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const route = routeOf(req);
      const status = aborted ? 499 : res.statusCode;
      const level: LogLevel = quiet.test(route) && status < 400 ? 'debug' : aborted ? 'warn' : levelOf(status);
      const size = res.getHeader('content-length');
      logger.entry(
        level,
        `${req.method} ${route} ${aborted ? 'aborted' : status} ${ms.toFixed(0)}ms`,
        {
          httpRequest: {
            requestMethod: req.method,
            requestUrl: route,
            status,
            latency: `${(ms / 1000).toFixed(3)}s`,
            ...(size !== undefined ? { responseSize: String(size) } : {}),
          },
          durationMs: Math.round(ms),
        },
        'HTTP',
      );
    };
    const context = {
      requestId,
      ...(trace?.traceId ? { traceId: trace.traceId } : {}),
      ...(trace?.spanId ? { spanId: trace.spanId } : {}),
      userId,
    };
    // the line of the answer is written in the context of its request (the listeners may run outside of it)
    res.on('finish', () => requestContext.run(context, () => finish(false)));
    res.on('close', () => requestContext.run(context, () => finish(!res.writableFinished)));
    requestContext.run(context, next);
  };
}
