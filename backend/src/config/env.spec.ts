import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('locally everything has a working default', () => {
    const env = loadEnv({});
    expect(env.port).toBe(3403);
    expect(env.databaseUrl).toMatch(/\/projects$/);
    expect(env.cookieName).toBe('mr_projects');
    expect(env.dataKey).toHaveLength(32);
    // the local keys are stable: encrypted data stays readable after a restart
    expect(loadEnv({}).dataKey.equals(env.dataKey)).toBe(true);
  });

  it('production asks for every secret', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL[\s\S]*SESSION_SECRET[\s\S]*DATA_ENCRYPTION_KEY/,
    );
  });

  it('production without PORTAL_TICKET_JWKS — the module on its own: no entrance from the portal', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://x@db/projects',
      SESSION_SECRET: 'x'.repeat(40),
      DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      PORTAL_JWKS_URL: 'http://portal-api:3001/api/portal/auth/.well-known/jwks.json',
    });
    expect(env.portalSso).toBe(false);
    expect(env.portalJwksUrl).toBe('');
    expect(env.signupOpen).toBe(true);
    expect(loadEnv({ SIGNUP_OPEN: 'false' }).signupOpen).toBe(false);
    expect(env.signupConfirmEmail).toBe(true);
    expect(loadEnv({ SIGNUP_CONFIRM_EMAIL: 'false' }).signupConfirmEmail).toBe(false);
  });

  it('production: the __Host- cookie and secure', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://x@db/projects',
      SESSION_SECRET: 'x'.repeat(40),
      DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      PORTAL_TICKET_JWKS: JSON.stringify({ keys: [{ kty: 'EC', crv: 'P-256', x: 'AA', y: 'BB', kid: 'tk-1' }] }),
      PORTAL_JWKS_URL: 'http://portal-api:3001/api/portal/auth/.well-known/jwks.json',
    });
    expect(env.cookieName).toBe('__Host-mr_projects');
    expect(env.cookieSecure).toBe(true);
    expect(env.dbMigrationsRun).toBe(false);
  });

  it('ADMIN_EMAIL: the main administrator — trimmed, lower case, a real email only', () => {
    expect(loadEnv({}).adminEmail).toBe('');
    expect(loadEnv({ ADMIN_EMAIL: '  Chief@Example.COM ' }).adminEmail).toBe('chief@example.com');
    expect(() => loadEnv({ ADMIN_EMAIL: 'not-an-email' })).toThrow(/ADMIN_EMAIL/);
  });

  it('PORTAL_TICKET_JWKS: public EC keys with a kid only', () => {
    const jwks = (keys: unknown[]) => ({ PORTAL_TICKET_JWKS: JSON.stringify({ keys }) });
    expect(() => loadEnv(jwks([{ kty: 'EC', crv: 'P-256', x: 'A', y: 'B', d: 'SECRET', kid: 'k' }]))).toThrow(
      /PORTAL_TICKET_JWKS/,
    );
    expect(() => loadEnv(jwks([{ kty: 'RSA', n: 'x', e: 'AQAB', kid: 'k' }]))).toThrow(/PORTAL_TICKET_JWKS/);
    expect(() => loadEnv({ PORTAL_TICKET_JWKS: 'not json' })).toThrow(/PORTAL_TICKET_JWKS/);
    expect(loadEnv(jwks([{ kty: 'EC', crv: 'P-256', x: 'A', y: 'B', kid: 'k' }])).portalTicketJwks?.keys).toHaveLength(
      1,
    );
    expect(loadEnv({}).portalTicketJwks).toBeNull();
  });
});
