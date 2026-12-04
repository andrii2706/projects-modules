import 'reflect-metadata';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { PublicLimiter } from './auth/public-limiter.service.js';
import { base32Decode, hotp, totpStep } from './auth/utils/totp.utils.js';

/**
 * The module on its own: a company registers itself (confirmed by the link of a letter), its head signs in with the
 * password and sets up the code from the phone, invites a colleague by a letter, a new password by a link; the same
 * person later comes from the portal — the same account. Against a local Postgres only; every person is fictional.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_own_e2e';

describe('projects — the own sign-in', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let mailDir = '';
  let privateKey: CryptoKey;
  const http = () => request(app.getHttpServer());
  const password = 'Vyhadanyi-parol-2026';

  /** The link of the last letter to this email (the .eml written locally instead of sending). */
  const lastLink = (to: string, page: string) => {
    const files = readdirSync(mailDir).sort();
    for (const f of files.reverse()) {
      const text = readFileSync(join(mailDir, f), 'utf8')
        .replace(/=\r?\n/g, '')
        .replace(/=3D/g, '=');
      if (!text.includes(`To: ${to}`)) continue;
      const m = new RegExp(`/projects/${page}\\?token=([A-Za-z0-9_-]{43})`).exec(text);
      if (m) return m[1]!;
    }
    throw new Error(`немає листа ${page} для ${to}`);
  };
  const lettersTo = (to: string) =>
    readdirSync(mailDir).filter((f) => readFileSync(join(mailDir, f), 'utf8').includes(`To: ${to}`)).length;

  /** The code of the app for a key shown at the setting up. */
  const code = (secret: string, shift = 0) => hotp(base32Decode(secret.replace(/\s/g, '')), totpStep() + shift);
  const cookieOf = (res: request.Response) =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .find((c) => c.startsWith('mr_projects='))
      ?.split(';')[0] ?? '';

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
    mailDir = mkdtempSync(join(tmpdir(), 'projects-own-mail-'));
    process.env['MAIL_DIR'] = mailDir;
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
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let head = '';
  let headSecret = '';

  it('a company registers itself: nothing exists before the link of the letter', async () => {
    if (!pgAvailable) return;
    const options = await http().get('/api/auth/options').expect(200);
    expect(options.body).toEqual({ portal: true, signup: true });
    const weak = await http()
      .post('/api/auth/signup')
      .send({
        companyName: 'ТОВ «Вигадана»',
        edrpou: '40000001',
        fullName: 'Олена Вигадана',
        email: 'head@example.com',
        password: 'short',
      })
      .expect(400);
    expect(weak.body.errors[0].field).toBe('password');
    const sent = await http()
      .post('/api/auth/signup')
      .send({
        companyName: 'ТОВ «Вигадана»',
        edrpou: '40000001',
        fullName: 'Олена Вигадана',
        email: 'Head@Example.com',
        password,
      })
      .expect(202);
    expect(sent.body.message).toMatch(/надіслали лист/);
    // no account yet
    await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(401);
    const token = lastLink('head@example.com', 'signup/confirm');
    await http().post('/api/auth/signup/confirm').send({ token }).expect(200, { email: 'head@example.com' });
    // the link works once
    await http().post('/api/auth/signup/confirm').send({ token }).expect(410);
    // the same company or email again: the same answer, the explanation only in the letter
    const before = lettersTo('other-head@example.com');
    const again = await http()
      .post('/api/auth/signup')
      .send({
        companyName: 'Інша назва',
        edrpou: '40000001',
        fullName: 'Інша Особа',
        email: 'other-head@example.com',
        password,
      })
      .expect(202);
    expect(again.body.message).toBe(sent.body.message);
    expect(lettersTo('other-head@example.com')).toBe(before + 1);
  });

  it('the first sign-in sets up the code from the phone; then the password + the code', async () => {
    if (!pgAvailable) return;
    await http().post('/api/auth/login').send({ email: 'head@example.com', password: 'wrong-password-1' }).expect(401);
    const first = await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(200);
    expect(first.body.twoFactor).toBe('SETUP');
    expect(cookieOf(first)).toBe('');
    const setup = await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(200);
    headSecret = setup.body.secret as string;
    expect(setup.body.qr.size).toBeGreaterThan(20);
    await http().post('/api/auth/login/enable').send({ ticket: first.body.ticket, code: '000000' }).expect(400);
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: first.body.ticket, code: code(headSecret, -1) })
      .expect(200);
    expect(enabled.body.recoveryCodes).toHaveLength(10);
    expect(enabled.body.user).toMatchObject({ email: 'head@example.com', role: 'DIRECTOR' });
    head = cookieOf(enabled);
    const session = await http().get('/api/auth/session').set('Cookie', head).expect(200);
    expect(session.body.user).toMatchObject({ via: 'login', legalEntityName: 'ТОВ «Вигадана»' });

    // the next time: the password, then the code (a code is never accepted twice)
    const second = await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(200);
    expect(second.body.twoFactor).toBe('CODE');
    await http()
      .post('/api/auth/login/code')
      .send({ ticket: second.body.ticket, code: code(headSecret, -1) })
      .expect(401);
    const third = await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(200);
    const signed = await http()
      .post('/api/auth/login/code')
      .send({ ticket: third.body.ticket, code: enabled.body.recoveryCodes[0] })
      .expect(200);
    expect(cookieOf(signed)).not.toBe('');
    // a ticket of the code step does not set up a new key
    await http().post('/api/auth/login/setup').send({ ticket: third.body.ticket }).expect(401);
  });

  it('the head invites a colleague: the link of the letter sets his password', async () => {
    if (!pgAvailable) return;
    await http()
      .post('/api/access/invitations')
      .set('Cookie', head)
      .send({ email: 'hr@example.com', role: 'HR' })
      .expect(201);
    const token = lastLink('hr@example.com', 'invite');
    const info = await http().post('/api/auth/invitation').send({ token }).expect(200);
    expect(info.body).toEqual({ email: 'hr@example.com', company: 'ТОВ «Вигадана»', role: 'HR' });
    await http()
      .post('/api/auth/invitation/accept')
      .send({ token, fullName: 'Тарас Умовний', password: 'Inshyi-parol-2026' })
      .expect(200);
    await http().post('/api/auth/invitation').send({ token }).expect(404);
    const login = await http().post('/api/auth/login').send({ email: 'hr@example.com', password: 'Inshyi-parol-2026' });
    expect(login.body.twoFactor).toBe('SETUP');
    const list = await http().get('/api/access').set('Cookie', head).expect(200);
    expect(list.body.accounts.map((a: { email: string }) => a.email).sort()).toEqual([
      'head@example.com',
      'hr@example.com',
    ]);
  });

  it('the head sets how the company works: the words of the module and of its errors follow it', async () => {
    if (!pgAvailable) return;
    const before = await http().get('/api/company').set('Cookie', head).expect(200);
    expect(before.body).toMatchObject({ industry: 'general', industryChosen: false, edrpou: '40000001' });
    await http().patch('/api/company').set('Cookie', head).send({ industry: 'space' }).expect(400);
    const after = await http().patch('/api/company').set('Cookie', head).send({ industry: 'audit' }).expect(200);
    expect(after.body).toMatchObject({ industry: 'audit', industryChosen: true });
    const session = await http().get('/api/auth/session').set('Cookie', head).expect(200);
    expect(session.body.user).toMatchObject({ industry: 'audit', industryChosen: true });
    // a project is a client: its template of an audit firm
    const project = await http()
      .post('/api/projects')
      .set('Cookie', head)
      .send({ name: 'ТОВ «Вигаданий клієнт»', key: 'ВК', template: 'audit-client' })
      .expect(201);
    expect(project.body.columns.map((c: { name: string }) => c.name)).toEqual([
      'Заплановано',
      'Планування й ризики',
      'Процедури',
      'Перевірка менеджером',
      'Звіт клієнту',
      'Завершено',
    ]);
    const work = await http()
      .post(`/api/projects/${encodeURIComponent('ВК')}/issues`)
      .set('Cookie', head)
      .send({ title: 'Аудит фінзвітності 2026', type: 'epic' })
      .expect(201);
    const wrong = await http()
      .post(`/api/projects/${encodeURIComponent('ВК')}/issues`)
      .set('Cookie', head)
      .send({ title: 'Інвентаризація', type: 'epic', parentKey: work.body.key });
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toBe('«Робота» не може мати батьківської картки');
  });

  it('a new password by a link: the same answer for any email; the old sessions end', async () => {
    if (!pgAvailable) return;
    const unknown = await http().post('/api/auth/password/forgot').send({ email: 'nobody@example.com' }).expect(202);
    const known = await http().post('/api/auth/password/forgot').send({ email: 'head@example.com' }).expect(202);
    expect(known.body).toEqual(unknown.body);
    const token = lastLink('head@example.com', 'reset');
    await http().post('/api/auth/password/reset').send({ token, password: 'abc' }).expect(400);
    await http().post('/api/auth/password/reset').send({ token, password: 'Novyi-parol-2026-x' }).expect(200);
    await http().post('/api/auth/password/reset').send({ token, password: 'Novyi-parol-2026-y' }).expect(410);
    // the session issued before the new password is over
    await http().get('/api/access').set('Cookie', head).expect(401);
    await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(401);
    const fresh = await http()
      .post('/api/auth/login')
      .send({ email: 'head@example.com', password: 'Novyi-parol-2026-x' });
    expect(fresh.body.twoFactor).toBe('CODE');
  });

  it('the same person from the portal: tied to the same account only when the portal names the same company', async () => {
    if (!pgAvailable) return;
    const ticket = (company: string, sub: string) =>
      new SignJWT({
        typ: 'sso',
        email: 'head@example.com',
        name: 'Олена Вигадана',
        role: 'DIRECTOR',
        company: { code: company, name: 'x' },
        next: '/projects/',
      })
        .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
        .setSubject(sub)
        .setIssuer('mr-identity')
        .setAudience('projects')
        .setJti(crypto.randomUUID())
        .setExpirationTime('60s')
        .sign(privateKey);
    const wrong = await http().get(
      `/api/auth/sso?ticket=${await ticket('49999999', '55555555-5555-4555-8555-555555555555')}`,
    );
    expect(wrong.headers['location']).toBe('/projects/signin?reason=company');
    const right = await http().get(
      `/api/auth/sso?ticket=${await ticket('40000001', '55555555-5555-4555-8555-555555555555')}`,
    );
    expect(right.headers['location']).toBe('/projects/');
    const session = await http().get('/api/auth/session').set('Cookie', cookieOf(right)).expect(200);
    expect(session.body.user).toMatchObject({ email: 'head@example.com', role: 'DIRECTOR', via: 'portal' });
    // another account of the portal with the same email does not take it over
    const other = await http().get(
      `/api/auth/sso?ticket=${await ticket('40000001', '66666666-6666-4666-8666-666666666666')}`,
    );
    expect(other.headers['location']).toBe('/projects/signin?reason=no-access');
  });

  it('the main administrator (ADMIN_EMAIL) signs in here: his password by a link, any company, everything', async () => {
    if (!pgAvailable) return;
    // made at the start without a password: the password + the code are refused until he sets one by a link
    await http().post('/api/auth/login').send({ email: 'chief@example.com', password }).expect(401);
    await http().post('/api/auth/password/forgot').send({ email: 'chief@example.com' }).expect(202);
    const token = lastLink('chief@example.com', 'reset');
    await http().post('/api/auth/password/reset').send({ token, password: 'Holovnyi-parol-2026' }).expect(200);
    const first = await http()
      .post('/api/auth/login')
      .send({ email: 'chief@example.com', password: 'Holovnyi-parol-2026' })
      .expect(200);
    expect(first.body.twoFactor).toBe('SETUP');
    const setup = await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(200);
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: first.body.ticket, code: code(setup.body.secret as string) })
      .expect(200);
    const chief = cookieOf(enabled);
    const session = await http().get('/api/auth/session').set('Cookie', chief).expect(200);
    expect(session.body.user).toMatchObject({ role: 'ADMIN', via: 'login', support: null });
    expect(session.body.user.legalEntityName).toBeTruthy();

    // every company; a move to one of them is in its journal
    const companies = await http().get('/api/auth/companies').set('Cookie', chief).expect(200);
    const vyhadana = (companies.body as { id: string; name: string }[]).find((c) => c.name === 'ТОВ «Вигадана»')!;
    expect(vyhadana).toBeTruthy();
    const moved = await http()
      .post('/api/auth/company')
      .set('Cookie', chief)
      .send({ legalEntityId: vyhadana.id })
      .expect(200);
    const inside = cookieOf(moved);
    expect(inside).not.toBe('');
    const now = await http().get('/api/auth/session').set('Cookie', inside).expect(200);
    expect(now.body.user).toMatchObject({ role: 'ADMIN', legalEntityName: 'ТОВ «Вигадана»' });

    // he sees and changes everything there, the access too
    const projects = await http().get('/api/projects').set('Cookie', inside).expect(200);
    expect((projects.body as { key: string }[]).map((p) => p.key)).toContain('ВК');
    const list = await http().get('/api/access').set('Cookie', inside).expect(200);
    expect(list.body.accounts.map((a: { email: string }) => a.email)).not.toContain('chief@example.com');
    await http()
      .post('/api/access/invitations')
      .set('Cookie', inside)
      .send({ email: 'accountant@example.com', role: 'HR' })
      .expect(201);

    // the others never get the list of the companies nor move
    await http()
      .get('/api/auth/companies')
      .set('Cookie', head)
      .expect((r) => expect([401, 403]).toContain(r.status));
  });

  it('wrong passwords in a row lock the account', async () => {
    if (!pgAvailable) return;
    // a fresh window of the limit of the address (the tests before signed in many times from the same one)
    (app.get(PublicLimiter) as unknown as { hits: Map<string, unknown> }).hits.clear();
    for (let i = 0; i < 4; i++) {
      await http()
        .post('/api/auth/login')
        .send({ email: 'hr@example.com', password: `wrong-${i}-password` })
        .expect(401);
    }
    const locked = await http().post('/api/auth/login').send({ email: 'hr@example.com', password: 'wrong-5-password' });
    expect(locked.body.message).toMatch(/заблоковано/);
    const right = await http().post('/api/auth/login').send({ email: 'hr@example.com', password: 'Inshyi-parol-2026' });
    expect(right.status).toBe(401);
    expect(right.body.message).toMatch(/заблоковано/);
  });
});
