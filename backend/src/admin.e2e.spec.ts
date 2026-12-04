import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { PublicLimiter } from './auth/public-limiter.service.js';
import { base32Decode, hotp, totpStep } from './auth/utils/totp.utils.js';

/**
 * The main administrator as in «Військовий облік»: no company of his own — every company and every account of the
 * module; a page of one company is named by the request. He creates accounts with a temporary password (changed at
 * the first sign-in), blocks, unlocks, resets the code from the phone. Against a local Postgres only; every person
 * and company is fictional.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_admin_e2e';

describe('projects — the main administrator', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let privateKey: CryptoKey;
  const http = () => request(app.getHttpServer());
  const password = 'Vyhadanyi-parol-2026';
  const sql = async (text: string, values: unknown[] = []) => {
    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    try {
      return (await raw.query(text, values)).rows;
    } finally {
      await raw.end();
    }
  };
  const cookieOf = (res: request.Response) =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .find((c) => c.startsWith('mr_projects='))
      ?.split(';')[0] ?? '';
  const code = (secret: string, shift = 0) => hotp(base32Decode(secret.replace(/\s/g, '')), totpStep() + shift);
  const fresh = () => (app.get(PublicLimiter) as unknown as { hits: Map<string, unknown> }).hits.clear();

  /** The first sign-in: the password, then setting up the code from the phone. */
  const firstSignIn = async (email: string, pass = password) => {
    fresh();
    const first = await http().post('/api/auth/login').send({ email, password: pass }).expect(200);
    expect(first.body.twoFactor).toBe('SETUP');
    const setup = await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(200);
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: first.body.ticket, code: code(setup.body.secret as string) })
      .expect(200);
    return { cookie: cookieOf(enabled), secret: setup.body.secret as string };
  };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: `${BASE}/postgres` });
    try {
      await admin.connect();
    } catch {
      pgAvailable = false;
      return;
    }
    await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.query(`CREATE DATABASE ${DB}`);
    await admin.end();
    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'portal-1', alg: 'ES256', use: 'sig' };
    process.env['PORTAL_TICKET_JWKS'] = JSON.stringify({ keys: [jwk] });
    process.env['DATABASE_URL'] = `${BASE}/${DB}`;
    process.env['DB_MIGRATIONS_RUN'] = 'true';
    process.env['MAIL_DIR'] = mkdtempSync(join(tmpdir(), 'projects-admin-mail-'));
    process.env['ADMIN_EMAIL'] = 'chief@example.com';
    const { AppModule } = await import('./app.module.js');
    const { validationExceptionFactory } = await import('./common/validators/validation.js');
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = ref.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();
    // two fictional companies, their people with a password (the code from the phone is set up at the first sign-in)
    const hash = await bcrypt.hash(password, 4);
    await sql(
      `INSERT INTO legal_entities (edrpou, name, source, billing_required, billing_since)
       VALUES ('40000101', 'ТОВ «Альфа Умовна»', 'self', true, CURRENT_DATE), ('40000102', 'ТОВ «Бета Вигадана»', 'portal', false, NULL)`,
    );
    await sql(
      `INSERT INTO billing_subscriptions (legal_entity_id, plan, trial_until)
       SELECT id, 'MONTHLY', CURRENT_DATE + 10 FROM legal_entities WHERE edrpou = '40000101'`,
    );
    for (const [email, name, role, edrpou] of [
      ['director@example.com', 'Олена Умовна', 'DIRECTOR', '40000101'],
      ['hr@example.com', 'Тарас Вигаданий', 'HR', '40000101'],
      ['beta-head@example.com', 'Ірина Бетова', 'DIRECTOR', '40000102'],
    ]) {
      await sql(
        `INSERT INTO accounts (id, email, full_name, role, legal_entity_id, password_hash)
         VALUES (gen_random_uuid(), $1, $2, $3, (SELECT id FROM legal_entities WHERE edrpou = $4), $5)`,
        [email, name, role, edrpou, hash],
      );
    }
    // the main administrator of ADMIN_EMAIL is made at the start without a password — a fictional one here
    await sql(`UPDATE accounts SET password_hash = $1 WHERE email = 'chief@example.com'`, [hash]);
    // another main administrator comes from the portal (a support access)
    await sql(
      `INSERT INTO access_invitations (email, role, legal_entity_id, expires_at)
       VALUES ('support@example.com', 'ADMIN', NULL, now() + interval '14 days')`,
    );
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let chief = '';
  let director = '';
  let hr = '';
  let alpha = '';
  let beta = '';

  it('signs in without a company and sees every company', async () => {
    if (!pgAvailable) return;
    chief = (await firstSignIn('chief@example.com')).cookie;
    const session = await http().get('/api/auth/session').set('Cookie', chief).expect(200);
    expect(session.body.user).toMatchObject({ role: 'ADMIN', legalEntityId: null, legalEntityName: null });
    const companies = await http().get('/api/admin/companies').set('Cookie', chief).expect(200);
    const rows = companies.body as { id: string; name: string; payment: string; head: { email: string } | null }[];
    alpha = rows.find((c) => c.name === 'ТОВ «Альфа Умовна»')!.id;
    beta = rows.find((c) => c.name === 'ТОВ «Бета Вигадана»')!.id;
    expect(rows.find((c) => c.id === alpha)).toMatchObject({
      payment: 'TRIAL',
      head: { email: 'director@example.com' },
    });
    expect(rows.find((c) => c.id === beta)).toMatchObject({ payment: 'NOT_REQUIRED', offer: 'NOT_REQUIRED' });
    // the company switch is gone: the request names a company instead
    await http().post('/api/auth/company').set('Cookie', chief).send({ legalEntityId: alpha }).expect(404);
    await http().get('/api/auth/companies').set('Cookie', chief).expect(404);
  });

  it('works with the data of every company; a page of one company is named by the request', async () => {
    if (!pgAvailable) return;
    director = (await firstSignIn('director@example.com')).cookie;
    await http().post('/api/projects').set('Cookie', director).send({ name: 'Річний аудит', key: 'РА' }).expect(201);
    // the main administrator makes a project in another company: he names it
    await http().post('/api/projects').set('Cookie', chief).send({ name: 'Без компанії', key: 'БК' }).expect(409);
    await http()
      .post('/api/projects')
      .set('Cookie', chief)
      .set('X-Company-Id', beta)
      .send({ name: 'Впровадження', key: 'РА' })
      .expect(201);
    const all = await http().get('/api/projects').set('Cookie', chief).expect(200);
    expect((all.body as { key: string; company: { name: string } }[]).map((p) => p.company.name).sort()).toEqual([
      'ТОВ «Альфа Умовна»',
      'ТОВ «Бета Вигадана»',
    ]);
    // the same key in two companies: he names the company
    await http()
      .get(`/api/projects/${encodeURIComponent('РА')}`)
      .set('Cookie', chief)
      .expect(409);
    const one = await http()
      .get(`/api/projects/${encodeURIComponent('РА')}`)
      .set('Cookie', chief)
      .set('X-Company-Id', alpha)
      .expect(200);
    expect(one.body.name).toBe('Річний аудит');
    const filtered = await http().get('/api/projects').set('Cookie', chief).set('X-Company-Id', beta).expect(200);
    expect((filtered.body as { name: string }[]).map((p) => p.name)).toEqual(['Впровадження']);
    await http().get('/api/dashboard').set('Cookie', chief).expect(409);
    await http().get('/api/dashboard').set('Cookie', chief).set('X-Company-Id', alpha).expect(200);
    await http().get('/api/home').set('Cookie', chief).expect(200);
    await http()
      .get('/api/projects')
      .set('Cookie', chief)
      .set('X-Company-Id', '00000000-0000-4000-8000-000000000000')
      .expect(404);
    // the people of a company never name another one: the header means nothing for them
    const own = await http().get('/api/projects').set('Cookie', director).set('X-Company-Id', beta).expect(200);
    expect((own.body as { name: string; company: unknown }[]).map((p) => [p.name, p.company])).toEqual([
      ['Річний аудит', null],
    ]);
  });

  it('only the main administrator signed in here: a head of a company and a support access — 403', async () => {
    if (!pgAvailable) return;
    await http().get('/api/admin/users').set('Cookie', director).expect(403);
    await http().get('/api/admin/companies').set('Cookie', director).expect(403);
    const ticket = await new SignJWT({
      typ: 'sso',
      email: 'support@example.com',
      name: 'Підтримка Умовна',
      role: 'ADMIN',
      company: { code: '40000101', name: 'ТОВ «Альфа Умовна»' },
      next: '/projects/',
      support: { reason: 'Перевірка налаштувань', until: Math.floor(Date.now() / 1000) + 600 },
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
      .setSubject('77777777-7777-4777-8777-777777777777')
      .setIssuer('mr-identity')
      .setAudience('projects')
      .setJti(crypto.randomUUID())
      .setExpirationTime('60s')
      .sign(privateKey);
    const sso = await http().get(`/api/auth/sso?ticket=${ticket}`);
    const support = cookieOf(sso);
    expect(support).not.toBe('');
    await http().get('/api/admin/users').set('Cookie', support).expect(403);
    await http().get('/api/admin/activity').set('Cookie', support).expect(403);
  });

  it('the accounts: search, filters and pages', async () => {
    if (!pgAvailable) return;
    const all = await http().get('/api/admin/users').set('Cookie', chief).expect(200);
    expect(all.body.total).toBe(5);
    const chiefRow = (all.body.rows as { email: string; protected: boolean; self: boolean }[]).find(
      (r) => r.email === 'chief@example.com',
    );
    expect(chiefRow).toMatchObject({ protected: true, self: true });
    const byCompany = await http().get('/api/admin/users').query({ search: 'АЛЬФА' }).set('Cookie', chief).expect(200);
    expect((byCompany.body.rows as { email: string }[]).map((r) => r.email).sort()).toEqual([
      'director@example.com',
      'hr@example.com',
    ]);
    const injected = await http()
      .get('/api/admin/users')
      .query({ search: "' OR 1=1 --" })
      .set('Cookie', chief)
      .expect(200);
    expect(injected.body.total).toBe(0);
    const page = await http().get('/api/admin/users').query({ limit: 2, offset: 2 }).set('Cookie', chief).expect(200);
    expect(page.body).toMatchObject({ total: 5, limit: 2, offset: 2 });
    expect(page.body.rows).toHaveLength(2);
    const nomfa = await http().get('/api/admin/users').query({ status: 'nomfa' }).set('Cookie', chief).expect(200);
    expect((nomfa.body.rows as { email: string }[]).map((r) => r.email).sort()).toEqual([
      'beta-head@example.com',
      'hr@example.com',
      'support@example.com',
    ]);
    const ofBeta = await http().get('/api/admin/users').query({ companyId: beta }).set('Cookie', chief).expect(200);
    expect(ofBeta.body.total).toBe(1);
    await http().get('/api/admin/users').query({ status: 'deleted' }).set('Cookie', chief).expect(400);
  });

  it('a new account with a temporary password: changed at the first sign-in, then the code', async () => {
    if (!pgAvailable) return;
    await http()
      .post('/api/admin/users')
      .set('Cookie', chief)
      .send({ email: 'new@example.com', fullName: 'Нова Особа', role: 'HR' })
      .expect(400);
    const made = await http()
      .post('/api/admin/users')
      .set('Cookie', chief)
      .send({ email: 'New@Example.com', fullName: 'Нова Особа', role: 'HR', legalEntityId: beta })
      .expect(201);
    expect(made.body.user).toMatchObject({ email: 'new@example.com', mustChangePassword: true, company: { id: beta } });
    const temporary = made.body.temporaryPassword as string;
    await http()
      .post('/api/admin/users')
      .set('Cookie', chief)
      .send({ email: 'new@example.com', fullName: 'Ще Одна', role: 'HR', legalEntityId: beta })
      .expect(400);
    fresh();
    const first = await http().post('/api/auth/login').send({ email: 'new@example.com', password: temporary });
    expect(first.body.twoFactor).toBe('PASSWORD');
    // the code steps never pass over the temporary password
    await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(401);
    await http().post('/api/auth/login/password').send({ ticket: first.body.ticket, newPassword: 'short' }).expect(400);
    const next = await http()
      .post('/api/auth/login/password')
      .send({ ticket: first.body.ticket, newPassword: 'Vlasnyi-parol-2026' })
      .expect(200);
    expect(next.body.twoFactor).toBe('SETUP');
    await http().post('/api/auth/login').send({ email: 'new@example.com', password: temporary }).expect(401);
    const again = await http()
      .post('/api/auth/login')
      .send({ email: 'new@example.com', password: 'Vlasnyi-parol-2026' })
      .expect(200);
    expect(again.body.twoFactor).toBe('SETUP');

    // a new temporary password: the own one stops working
    const id = made.body.user.id as string;
    const reset = await http().post(`/api/admin/users/${id}/reset-password`).set('Cookie', chief).expect(200);
    await http().post('/api/auth/login').send({ email: 'new@example.com', password: 'Vlasnyi-parol-2026' }).expect(401);
    const temp = await http()
      .post('/api/auth/login')
      .send({ email: 'new@example.com', password: reset.body.temporaryPassword })
      .expect(200);
    expect(temp.body.twoFactor).toBe('PASSWORD');
    // an expired temporary password is refused
    await sql(`UPDATE accounts SET temporary_password_expires_at = now() - interval '1 hour' WHERE id = $1`, [id]);
    const expired = await http()
      .post('/api/auth/login')
      .send({ email: 'new@example.com', password: reset.body.temporaryPassword })
      .expect(401);
    expect(expired.body.message).toMatch(/прострочено/);
  });

  it('block: the next request of the person — 401, the sign-in refused; unblock brings it back', async () => {
    if (!pgAvailable) return;
    hr = (await firstSignIn('hr@example.com')).cookie;
    await http().get('/api/projects').set('Cookie', hr).expect(200);
    const [row] = await sql(`SELECT id FROM accounts WHERE email = 'hr@example.com'`);
    const blocked = await http().post(`/api/admin/users/${row.id}/block`).set('Cookie', chief).expect(200);
    expect(blocked.body.isActive).toBe(false);
    await http().get('/api/projects').set('Cookie', hr).expect(401);
    fresh();
    await http().post('/api/auth/login').send({ email: 'hr@example.com', password }).expect(401);
    await http().post(`/api/admin/users/${row.id}/unblock`).set('Cookie', chief).expect(200);
    const back = await http().post('/api/auth/login').send({ email: 'hr@example.com', password }).expect(200);
    expect(back.body.twoFactor).toBe('CODE');
  });

  it('reset of the code from the phone: signed out, the next sign-in sets it up again', async () => {
    if (!pgAvailable) return;
    const [row] = await sql(`SELECT id FROM accounts WHERE email = 'director@example.com'`);
    await http().post(`/api/admin/users/${row.id}/reset-2fa`).set('Cookie', chief).expect(200);
    await http().get('/api/projects').set('Cookie', director).expect(401);
    fresh();
    const next = await http().post('/api/auth/login').send({ email: 'director@example.com', password }).expect(200);
    expect(next.body.twoFactor).toBe('SETUP');
  });

  it('unlock: the lock of the sign-in and the wrong attempts are cleared', async () => {
    if (!pgAvailable) return;
    await sql(
      `UPDATE accounts SET locked_until = now() + interval '10 minutes', failed_count = 3 WHERE email = 'beta-head@example.com'`,
    );
    const locked = await http().get('/api/admin/users').query({ status: 'locked' }).set('Cookie', chief).expect(200);
    const [row] = locked.body.rows as { id: string; lockedUntil: string | null }[];
    expect(row?.lockedUntil).not.toBeNull();
    const unlocked = await http().post(`/api/admin/users/${row!.id}/unlock`).set('Cookie', chief).expect(200);
    expect(unlocked.body.lockedUntil).toBeNull();
    const [db] = await sql(`SELECT failed_count, locked_until FROM accounts WHERE id = $1`, [row!.id]);
    expect(db).toEqual({ failed_count: 0, locked_until: null });
  });

  it('never himself; the account of ADMIN_EMAIL is protected from another main administrator', async () => {
    if (!pgAvailable) return;
    const [me] = await sql(`SELECT id FROM accounts WHERE email = 'chief@example.com'`);
    const self = await http().post(`/api/admin/users/${me.id}/block`).set('Cookie', chief).expect(409);
    expect(self.body.message).toMatch(/власний/);
    await http()
      .patch(`/api/admin/users/${me.id}`)
      .set('Cookie', chief)
      .send({ role: 'HR', legalEntityId: alpha })
      .expect(409);
    const deputy = await http()
      .post('/api/admin/users')
      .set('Cookie', chief)
      .send({ email: 'deputy@example.com', fullName: 'Заступник Умовний', role: 'ADMIN', legalEntityId: alpha })
      .expect(201);
    expect(deputy.body.user.company).toBeNull();
    fresh();
    const first = await http()
      .post('/api/auth/login')
      .send({ email: 'deputy@example.com', password: deputy.body.temporaryPassword })
      .expect(200);
    const setup = await http()
      .post('/api/auth/login/password')
      .send({ ticket: first.body.ticket, newPassword: 'Zastupnyk-parol-2026' })
      .expect(200);
    const qr = await http().post('/api/auth/login/setup').send({ ticket: setup.body.ticket }).expect(200);
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: setup.body.ticket, code: code(qr.body.secret as string) })
      .expect(200);
    const second = cookieOf(enabled);
    const refused = await http().post(`/api/admin/users/${me.id}/block`).set('Cookie', second).expect(403);
    expect(refused.body.message).toMatch(/ADMIN_EMAIL/);
    await http().post(`/api/admin/users/${me.id}/reset-2fa`).set('Cookie', second).expect(403);
    // he manages the other accounts, the role and the company too (the person signs in again)
    const [row] = await sql(`SELECT id FROM accounts WHERE email = 'new@example.com'`);
    const moved = await http()
      .patch(`/api/admin/users/${row.id}`)
      .set('Cookie', second)
      .send({ role: 'DIRECTOR', legalEntityId: alpha })
      .expect(200);
    expect(moved.body).toMatchObject({ role: 'DIRECTOR', company: { id: alpha } });
  });

  it('the requisites of a company and the journal of the module (newest first, by company)', async () => {
    if (!pgAvailable) return;
    const changed = await http()
      .patch(`/api/admin/companies/${beta}`)
      .set('Cookie', chief)
      .send({ address: 'м. Умовне, вул. Вигадана, 1', industry: 'legal' })
      .expect(200);
    expect(changed.body).toMatchObject({ address: 'м. Умовне, вул. Вигадана, 1', industry: 'legal' });
    const activity = await http().get('/api/admin/activity').query({ limit: 300 }).set('Cookie', chief).expect(400);
    expect(activity.status).toBe(400);
    const latest = await http().get('/api/admin/activity').query({ limit: 200 }).set('Cookie', chief).expect(200);
    const rows = latest.body as { at: string; action: string; fields: string[]; company: { id: string } | null }[];
    expect(rows[0]).toMatchObject({ action: 'ADMIN_COMPANY_UPDATE', fields: ['address', 'industry'] });
    expect(rows.map((r) => r.at)).toEqual(
      rows
        .map((r) => r.at)
        .sort()
        .reverse(),
    );
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['ADMIN_USER_BLOCK', 'ADMIN_USER_UNBLOCK', 'ADMIN_USER_RESET_2FA', 'ADMIN_USER_CREATE']),
    );
    const ofAlpha = await http()
      .get('/api/admin/activity')
      .query({ companyId: alpha })
      .set('Cookie', chief)
      .expect(200);
    expect((ofAlpha.body as { company: { id: string } }[]).every((r) => r.company.id === alpha)).toBe(true);
  });
});
