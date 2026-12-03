import type { IncomingMessage } from 'node:http';
import { applyVercelDefaults, toApiRequest } from './vercel.utils.js';

const SECRET = 'c'.repeat(40);
const request = (url: string, method = 'GET', headers: Record<string, string> = {}) =>
  ({ url, method, headers: { ...headers } }) as unknown as IncomingMessage;

describe('Vercel: the defaults of the stage', () => {
  it('addresses of the deployment, migrations at the start, the schedules from Vercel Cron', () => {
    const env: NodeJS.ProcessEnv = {
      VERCEL_PROJECT_PRODUCTION_URL: 'projects-stage.vercel.app',
      VERCEL_URL: 'projects-stage-abc123.vercel.app',
      CRON_SECRET: SECRET,
    };
    applyVercelDefaults(env);
    expect(env).toMatchObject({
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://projects-stage.vercel.app,https://projects-stage-abc123.vercel.app',
      APP_URL: 'https://projects-stage.vercel.app/projects/',
      DB_MIGRATIONS_RUN: 'true',
      TRUST_PROXY_HOPS: '1',
      NOTIFY_TICK: 'external',
      BANK_TICK: 'external',
      NOTIFY_TICK_TOKEN: SECRET,
      BANK_TICK_TOKEN: SECRET,
    });
  });

  it('what is set in the project settings wins; a short CRON_SECRET gives no token', () => {
    const env: NodeJS.ProcessEnv = {
      VERCEL_URL: 'x.vercel.app',
      APP_ORIGIN: 'https://stage.example.com',
      DB_MIGRATIONS_RUN: 'false',
      CRON_SECRET: 'short',
    };
    applyVercelDefaults(env);
    expect(env['APP_ORIGIN']).toBe('https://stage.example.com');
    expect(env['DB_MIGRATIONS_RUN']).toBe('false');
    expect(env['NOTIFY_TICK_TOKEN']).toBeUndefined();
  });
});

describe('Vercel: a request → the request of the API', () => {
  const env = { CRON_SECRET: SECRET, NOTIFY_TICK_TOKEN: 'n'.repeat(32), BANK_TICK_TOKEN: 'b'.repeat(32) };

  it('/projects/api/… → /api/… (as nginx), the query kept; the internal Google header dropped', () => {
    const req = request('/projects/api/projects?page=2', 'GET', { 'x-serverless-authorization': 'Bearer x' });
    toApiRequest(req, env);
    expect(req.url).toBe('/api/projects?page=2');
    expect(req.headers['x-serverless-authorization']).toBeUndefined();
    const other = request('/projects/apiary');
    toApiRequest(other, env);
    expect(other.url).toBe('/projects/apiary');
  });

  it('Vercel Cron with the right secret → POST with the token of the schedule', () => {
    const notify = request('/projects/api/internal/notifications/tick', 'GET', { authorization: `Bearer ${SECRET}` });
    toApiRequest(notify, env);
    expect(notify).toMatchObject({ url: '/api/internal/notifications/tick', method: 'POST' });
    expect(notify.headers['x-notify-token']).toBe(env.NOTIFY_TICK_TOKEN);
    expect(notify.headers.authorization).toBeUndefined();
    const bank = request('/projects/api/internal/bank/tick', 'GET', { authorization: `Bearer ${SECRET}` });
    toApiRequest(bank, env);
    expect(bank.headers['x-bank-token']).toBe(env.BANK_TICK_TOKEN);
  });

  it('a wrong secret or another path stays as it is (the API answers 404 / 401)', () => {
    const wrong = request('/projects/api/internal/notifications/tick', 'GET', { authorization: 'Bearer nope' });
    toApiRequest(wrong, env);
    expect(wrong.method).toBe('GET');
    expect(wrong.headers['x-notify-token']).toBeUndefined();
    const elsewhere = request('/projects/api/projects', 'GET', { authorization: `Bearer ${SECRET}` });
    toApiRequest(elsewhere, env);
    expect(elsewhere.method).toBe('GET');
    expect(elsewhere.headers['x-notify-token']).toBeUndefined();
  });
});
