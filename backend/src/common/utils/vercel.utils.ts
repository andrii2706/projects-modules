/**
 * «Керування проєктами» as one Vercel project (stage): the pages are static files, the API is one Vercel Function.
 * What nginx and Cloud Scheduler do on Cloud Run is done here, before a request reaches the API.
 */
import type { IncomingMessage } from 'node:http';

/** The address of the module under the domain: the pages at /projects/, the API at /projects/api/. */
export const MODULE_PATH = '/projects';

/** The calls of the schedules: Vercel Cron calls with GET and «Authorization: Bearer CRON_SECRET». */
const TICKS: Record<string, { header: string; token: string }> = {
  '/api/internal/notifications/tick': { header: 'x-notify-token', token: 'NOTIFY_TICK_TOKEN' },
  '/api/internal/bank/tick': { header: 'x-bank-token', token: 'BANK_TICK_TOKEN' },
};

const hosts = (env: NodeJS.ProcessEnv) =>
  [env['VERCEL_PROJECT_PRODUCTION_URL'], env['VERCEL_BRANCH_URL'], env['VERCEL_URL']].filter(
    (h, i, all): h is string => !!h && all.indexOf(h) === i,
  );

/**
 * The settings Vercel already knows are not asked for: the addresses of the deployment, the schedules (Vercel
 * Cron, its CRON_SECRET), the migrations at the start (a stage has no separate migration job), one proxy hop.
 * A value set in the project settings always wins.
 */
export function applyVercelDefaults(env: NodeJS.ProcessEnv): void {
  // a deployment of Vercel is always the «server» — not set in the project, so the build keeps its dev tools
  env['NODE_ENV'] ??= 'production';
  const own = hosts(env);
  if (!env['APP_ORIGIN'] && own.length) env['APP_ORIGIN'] = own.map((h) => `https://${h}`).join(',');
  if (!env['APP_URL'] && own[0]) env['APP_URL'] = `https://${own[0]}${MODULE_PATH}/`;
  env['DB_MIGRATIONS_RUN'] ??= 'true';
  env['TRUST_PROXY_HOPS'] ??= '1';
  // a timer inside a function stops between requests — the schedules come from outside
  env['NOTIFY_TICK'] ??= 'external';
  env['BANK_TICK'] ??= 'external';
  const cron = (env['CRON_SECRET'] ?? '').trim();
  if (cron.length >= 32) {
    env['NOTIFY_TICK_TOKEN'] ??= cron;
    env['BANK_TICK_TOKEN'] ??= cron;
  }
}

/**
 * A request of the browser or of Vercel Cron → the request the API expects:
 *  - /projects/api/… → /api/… (what nginx does with the prefix);
 *  - a call of Vercel Cron (GET, the right CRON_SECRET) on a schedule path → POST with the token header the API
 *    checks; a wrong or missing secret stays a GET — the API answers 404;
 *  - the header of Google's internal calls is never taken from outside.
 */
export function toApiRequest(req: IncomingMessage, env: NodeJS.ProcessEnv): void {
  let url = req.url ?? '/';
  if (url === MODULE_PATH + '/api' || url.startsWith(`${MODULE_PATH}/api/`) || url.startsWith(`${MODULE_PATH}/api?`)) {
    url = url.slice(MODULE_PATH.length);
  }
  req.url = url;
  delete req.headers['x-serverless-authorization'];

  const tick = TICKS[url.split('?')[0] ?? ''];
  const cron = (env['CRON_SECRET'] ?? '').trim();
  if (tick && req.method === 'GET' && cron.length >= 32 && req.headers.authorization === `Bearer ${cron}`) {
    req.method = 'POST';
    req.headers[tick.header] = env[tick.token] ?? '';
    req.headers['content-length'] = '0';
    delete req.headers.authorization;
  }
}
