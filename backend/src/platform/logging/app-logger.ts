import { ConsoleLogger, type LoggerService, type LogLevel } from '@nestjs/common';
import { redact } from './redact.js';
import { requestContext } from './request-context.js';

/** Cloud Logging reads the level of a JSON line from `severity`. */
export type Severity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';

export interface LoggingOptions {
  /** json — one JSON object per line (Cloud Run → Cloud Logging); pretty — the coloured lines of Nest (locally). */
  format: 'json' | 'pretty';
  /** The lowest level written. */
  level: LogLevel;
  /** The service in every JSON line (`serviceContext` of Error Reporting). */
  service: string;
  /** GOOGLE_CLOUD_PROJECT: the trace of a line becomes a link to its request in Cloud Trace. */
  project: string;
}

const ORDER: LogLevel[] = ['verbose', 'debug', 'log', 'warn', 'error', 'fatal'];
const SEVERITY: Record<LogLevel, Severity> = {
  verbose: 'DEBUG',
  debug: 'DEBUG',
  log: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

/**
 * The options from the environment: LOG_FORMAT (json | pretty), LOG_LEVEL (debug | log | warn | error).
 * Production and Cloud Run — JSON from the level «log»; locally — the readable lines from «debug».
 */
export function loggingOptions(service: string, env: NodeJS.ProcessEnv = process.env): LoggingOptions {
  const cloud = env['NODE_ENV'] === 'production' || !!env['K_SERVICE'];
  const format =
    env['LOG_FORMAT'] === 'json' || env['LOG_FORMAT'] === 'pretty' ? env['LOG_FORMAT'] : cloud ? 'json' : 'pretty';
  const asked = (env['LOG_LEVEL'] ?? '').trim().toLowerCase();
  const level = (ORDER as string[]).includes(asked) ? (asked as LogLevel) : cloud ? 'log' : 'debug';
  return { format, level, service: env['K_SERVICE'] || service, project: env['GOOGLE_CLOUD_PROJECT'] ?? '' };
}

/** The params of a Nest log call: the context is the last string; an Error (or a stack string) goes with errors. */
function split(params: unknown[], withStack: boolean): { context?: string; stack?: string; fields?: object } {
  const rest = [...params];
  const context = rest.length && typeof rest[rest.length - 1] === 'string' ? (rest.pop() as string) : undefined;
  let stack: string | undefined;
  let fields: object | undefined;
  for (const p of rest) {
    if (p instanceof Error) stack = p.stack ?? `${p.name}: ${p.message}`;
    else if (withStack && typeof p === 'string' && !stack) stack = p;
    else if (p && typeof p === 'object') fields = p;
  }
  return { ...(context ? { context } : {}), ...(stack ? { stack } : {}), ...(fields ? { fields } : {}) };
}

function text(message: unknown): string {
  if (message instanceof Error) return `${message.name}: ${message.message}`;
  if (typeof message === 'string') return message;
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}

/**
 * The logger of the API (Nest's LoggerService): every line is redacted (redact.ts) and, while a request is served,
 * carries its id, trace and account. In JSON every line is one object Cloud Logging understands: severity, message,
 * time, the trace; an error — its stack in `stack_trace` (Error Reporting groups by it).
 */
export class AppLogger implements LoggerService {
  private readonly pretty: ConsoleLogger | null;
  private readonly min: number;

  constructor(readonly options: LoggingOptions) {
    this.min = ORDER.indexOf(options.level);
    this.pretty =
      options.format === 'pretty' ? new ConsoleLogger({ logLevels: ORDER.slice(this.min), timestamp: false }) : null;
  }

  log(message: unknown, ...params: unknown[]) {
    this.write('log', message, params);
  }
  error(message: unknown, ...params: unknown[]) {
    this.write('error', message, params);
  }
  warn(message: unknown, ...params: unknown[]) {
    this.write('warn', message, params);
  }
  debug(message: unknown, ...params: unknown[]) {
    this.write('debug', message, params);
  }
  verbose(message: unknown, ...params: unknown[]) {
    this.write('verbose', message, params);
  }
  fatal(message: unknown, ...params: unknown[]) {
    this.write('fatal', message, params);
  }

  enabled(level: LogLevel): boolean {
    return ORDER.indexOf(level) >= this.min;
  }

  /** A line with fields of its own (the request log: httpRequest, durationMs…). */
  entry(level: LogLevel, message: string, fields: Record<string, unknown>, context?: string) {
    if (!this.enabled(level)) return;
    if (this.pretty) {
      const extra = Object.entries(fields)
        .filter(([k, v]) => k !== 'httpRequest' && k !== 'durationMs' && v !== undefined)
        .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
        .join(' ');
      this.printPretty(level, redact(extra ? `${message} ${extra}` : message), context);
      return;
    }
    this.json(level, message, context, undefined, fields);
  }

  private write(level: LogLevel, message: unknown, params: unknown[]) {
    if (!this.enabled(level)) return;
    const withStack = level === 'error' || level === 'fatal';
    const { context, stack, fields } = split(params, withStack);
    const errorStack = message instanceof Error ? message.stack : stack;
    if (this.pretty) {
      this.printPretty(level, redact(text(message)), context, errorStack ? redact(errorStack) : undefined);
      return;
    }
    this.json(level, text(message), context, errorStack, fields as Record<string, unknown> | undefined);
  }

  private printPretty(level: LogLevel, message: string, context?: string, stack?: string) {
    const ctx = requestContext.getStore();
    const line = ctx ? `${message} [${ctx.requestId.slice(0, 8)}]` : message;
    const args: unknown[] = level === 'error' || level === 'fatal' ? [line, stack, context] : [line, context];
    (this.pretty![level] as (...a: unknown[]) => void)(...args.filter((a) => a !== undefined));
  }

  private json(
    level: LogLevel,
    message: string,
    context: string | undefined,
    stack: string | undefined,
    fields: Record<string, unknown> | undefined,
  ) {
    const ctx = requestContext.getStore();
    const entry: Record<string, unknown> = {
      severity: SEVERITY[level],
      message: redact(message),
      time: new Date().toISOString(),
      ...(context ? { context } : {}),
      ...(fields ? redactFields(fields) : {}),
    };
    if (ctx) {
      entry['requestId'] = ctx.requestId;
      const userId = ctx.userId?.();
      if (userId) entry['userId'] = userId;
      if (ctx.traceId) {
        entry['logging.googleapis.com/trace'] = this.options.project
          ? `projects/${this.options.project}/traces/${ctx.traceId}`
          : ctx.traceId;
        if (ctx.spanId) entry['logging.googleapis.com/spanId'] = ctx.spanId;
      }
    }
    if (stack) {
      entry['stack_trace'] = redact(stack);
      entry['serviceContext'] = { service: this.options.service };
    }
    const line = JSON.stringify(entry);
    if (level === 'error' || level === 'fatal') process.stderr.write(`${line}\n`);
    else process.stdout.write(`${line}\n`);
  }
}

function redactFields(fields: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(redact(JSON.stringify(fields))) as Record<string, unknown>;
}
