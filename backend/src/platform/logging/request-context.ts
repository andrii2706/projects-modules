import { AsyncLocalStorage } from 'node:async_hooks';

/** What every log line written while a request is served carries: which request, which trace, whose account. */
export interface RequestContext {
  requestId: string;
  /** The trace of Google Cloud (X-Cloud-Trace-Context) — joins the lines of one request in Cloud Logging. */
  traceId?: string;
  spanId?: string;
  /** The account (id only, never an email): read when a line is written — a guard sets it after the request began. */
  userId?: () => string | undefined;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

/** X-Cloud-Trace-Context: TRACE_ID/SPAN_ID;o=1 */
export function parseTrace(header: string | string[] | undefined): { traceId: string; spanId?: string } | null {
  const value = Array.isArray(header) ? header[0] : header;
  const m = value ? /^([0-9a-f]{32})(?:\/(\d+))?/i.exec(value) : null;
  if (!m?.[1]) return null;
  return m[2] ? { traceId: m[1].toLowerCase(), spanId: m[2] } : { traceId: m[1].toLowerCase() };
}
