import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AppLogger, loggingOptions } from './app-logger.js';
import { redact, safePath } from './redact.js';
import { parseTrace, requestContext } from './request-context.js';
import { requestLogger, routeOf } from './request-logger.js';

/** The JSON lines a logger wrote (stdout and stderr). */
function capture() {
  const lines: Record<string, unknown>[] = [];
  const grab = (chunk: unknown) => {
    for (const l of String(chunk).split('\n').filter(Boolean)) lines.push(JSON.parse(l) as Record<string, unknown>);
    return true;
  };
  const out = vi.spyOn(process.stdout, 'write').mockImplementation(grab);
  const err = vi.spyOn(process.stderr, 'write').mockImplementation(grab);
  return {
    lines,
    restore: () => {
      out.mockRestore();
      err.mockRestore();
    },
  };
}

const json = (level: 'debug' | 'log' | 'warn' = 'log') =>
  new AppLogger({ format: 'json', level, service: 'test-api', project: 'demo-project' });

describe('redact — no personal data or secrets in the log', () => {
  it('masks emails, РНОКПП, card and account numbers, tokens, passwords of connection strings', () => {
    expect(redact('invitation for olena.vyhadana@example.com')).toBe('invitation for o***@example.com');
    expect(redact('РНОКПП 1234567890 checked')).toBe('РНОКПП ********90 checked');
    expect(redact('card 4111111111111111')).toBe('card **************11');
    expect(redact('/api/auth/sso?ticket=abc.def&next=/x')).toBe('/api/auth/sso?ticket=***&next=/x');
    expect(redact('Authorization: Bearer abc.DEF-123')).toBe('Authorization: Bearer ***');
    expect(redact('postgres://kadry:S3cret!@10.0.0.5:5432/kadry')).toBe('postgres://kadry:***@10.0.0.5:5432/kadry');
    expect(redact('UA213223130000026007233566001 paid')).toBe('UA**[iban] paid');
    expect(redact('session eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.c2lnbmF0dXJlLXZhbHVl')).toBe('session [jwt]');
  });

  it('keeps what a log needs: dates, statuses, ЄДРПОУ, ids', () => {
    const text = 'invoice 2026-12-02 status 500 company 40000001 account 3f1e9a52-0c1b-4c55-9d1e-2f7b8a6c4d10';
    expect(redact(text)).toBe(text);
  });

  it('a path without values: ids, numbers and anything not a route word are replaced, the query dropped', () => {
    expect(safePath('/api/employees/3f1e9a52-0c1b-4c55-9d1e-2f7b8a6c4d10?q=Петренко')).toBe('/api/employees/:id');
    expect(safePath('/api/letters/42/notice')).toBe('/api/letters/:n/notice');
    expect(safePath('/api/search/%D0%9F%D0%B5%D1%82%D1%80%D0%B5%D0%BD%D0%BA%D0%BE')).toBe('/api/search/:x');
    expect(safePath('/api/unsubscribe/AbC_dEf-123')).toBe('/api/unsubscribe/:x');
  });
});

describe('AppLogger — JSON lines for Cloud Logging', () => {
  it('severity, message, context; an error — its stack and the service', () => {
    const c = capture();
    try {
      const logger = json();
      logger.log('Started', 'Bootstrap');
      logger.error('Letter not sent', new Error('SMTP timeout'), 'Mail');
      logger.debug('below the level — not written', 'Mail');
    } finally {
      c.restore();
    }
    expect(c.lines).toHaveLength(2);
    expect(c.lines[0]).toMatchObject({ severity: 'INFO', message: 'Started', context: 'Bootstrap' });
    expect(c.lines[1]).toMatchObject({ severity: 'ERROR', message: 'Letter not sent', context: 'Mail' });
    expect(String(c.lines[1]!['stack_trace'])).toContain('SMTP timeout');
    expect(c.lines[1]!['serviceContext']).toEqual({ service: 'test-api' });
  });

  it('a Nest Logger instance goes through it (the context of the class), the message redacted', () => {
    const logger = json();
    Logger.overrideLogger(logger);
    const c = capture();
    try {
      new Logger('Access').warn('invitation for someone@example.com refused');
    } finally {
      c.restore();
      Logger.overrideLogger(false);
    }
    expect(c.lines[0]).toMatchObject({
      severity: 'WARNING',
      context: 'Access',
      message: 'invitation for s***@example.com refused',
    });
  });

  it('inside a request: its id, the trace of Cloud Run and the account (id only)', () => {
    const c = capture();
    try {
      requestContext.run({ requestId: 'r-1', traceId: 'a'.repeat(32), spanId: '7', userId: () => 'u-1' }, () =>
        json().log('Employee saved', 'Employees'),
      );
    } finally {
      c.restore();
    }
    expect(c.lines[0]).toMatchObject({
      requestId: 'r-1',
      userId: 'u-1',
      'logging.googleapis.com/trace': `projects/demo-project/traces/${'a'.repeat(32)}`,
      'logging.googleapis.com/spanId': '7',
    });
  });

  it('the options: JSON from «log» in production and Cloud Run, readable from «debug» locally', () => {
    expect(loggingOptions('x', { NODE_ENV: 'production' })).toMatchObject({ format: 'json', level: 'log' });
    expect(loggingOptions('x', { K_SERVICE: 'kadry' })).toMatchObject({ format: 'json', service: 'kadry' });
    expect(loggingOptions('x', {})).toMatchObject({ format: 'pretty', level: 'debug' });
    expect(loggingOptions('x', { LOG_FORMAT: 'json', LOG_LEVEL: 'warn' })).toMatchObject({
      format: 'json',
      level: 'warn',
    });
    expect(loggingOptions('x', { LOG_LEVEL: 'loud' }).level).toBe('debug');
  });
});

describe('requestLogger — one line per request', () => {
  function serve(path: string, status: number, init: Partial<Request> = {}) {
    const req = Object.assign(new EventEmitter(), {
      method: 'GET',
      originalUrl: path,
      url: path,
      baseUrl: '',
      headers: { 'x-cloud-trace-context': `${'b'.repeat(32)}/9;o=1` },
      ...init,
    }) as unknown as Request;
    const headers: Record<string, string> = {};
    const res = Object.assign(new EventEmitter(), {
      statusCode: status,
      writableFinished: true,
      setHeader: (k: string, v: string) => (headers[k] = v),
      getHeader: (k: string) => (k === 'content-length' ? '123' : undefined),
    }) as unknown as Response;
    return { req, res, headers };
  }

  it('the route template, the status, the time; 5xx — ERROR; the id goes back in X-Request-Id', () => {
    const c = capture();
    const { req, res, headers } = serve('/api/employees/3f1e9a52-0c1b-4c55-9d1e-2f7b8a6c4d10?q=x', 500);
    try {
      const next = vi.fn(() => {
        (req as Request & { route: { path: string } }).route = { path: '/api/employees/:id' };
        (req as Request & { user: { id: string } }).user = { id: 'u-7' };
      }) as unknown as NextFunction;
      requestLogger(json())(req, res, next);
      res.emit('finish');
      res.emit('close');
    } finally {
      c.restore();
    }
    expect(headers['X-Request-Id']).toBe('b'.repeat(32));
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0]).toMatchObject({
      severity: 'ERROR',
      context: 'HTTP',
      userId: 'u-7',
      requestId: 'b'.repeat(32),
      httpRequest: { requestMethod: 'GET', requestUrl: '/api/employees/:id', status: 500, responseSize: '123' },
    });
    expect(String(c.lines[0]!['message'])).toMatch(/^GET \/api\/employees\/:id 500 \d+ms$/);
  });

  it('4xx — WARNING; an unmatched path without its values; health checks only at «debug»', () => {
    const c = capture();
    try {
      const a = serve('/api/nothing/1234567890', 404);
      requestLogger(json())(a.req, a.res, vi.fn() as unknown as NextFunction);
      a.res.emit('finish');
      const h = serve('/api/health', 200);
      requestLogger(json())(h.req, h.res, vi.fn() as unknown as NextFunction);
      h.res.emit('finish');
    } finally {
      c.restore();
    }
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0]).toMatchObject({ severity: 'WARNING', httpRequest: { requestUrl: '/api/nothing/:n' } });
  });

  it('a request the client left before the answer — «aborted», 499', () => {
    const c = capture();
    try {
      const a = serve('/api/reports', 200);
      (a.res as unknown as { writableFinished: boolean }).writableFinished = false;
      requestLogger(json())(a.req, a.res, vi.fn() as unknown as NextFunction);
      a.res.emit('close');
    } finally {
      c.restore();
    }
    expect(c.lines[0]).toMatchObject({ severity: 'WARNING', httpRequest: { status: 499 } });
  });

  it('the trace header and the route of a request', () => {
    expect(parseTrace(`${'C'.repeat(32)}/12;o=1`)).toEqual({ traceId: 'c'.repeat(32), spanId: '12' });
    expect(parseTrace('garbage')).toBeNull();
    const req = {
      baseUrl: '/api',
      route: { path: '/letters/:id' },
      originalUrl: '/api/letters/5',
    } as unknown as Request;
    expect(routeOf(req)).toBe('/api/letters/:id');
    const notFound = {
      baseUrl: '',
      route: { path: '/api*path' },
      originalUrl: '/api/x/42?token=1',
    } as unknown as Request;
    expect(routeOf(notFound)).toBe('/api/x/:n');
  });
});
