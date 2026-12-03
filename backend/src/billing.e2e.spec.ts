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
import { base32Decode, hotp, totpStep } from './auth/utils/totp.utils.js';

/**
 * The own payment of the module: a company registered here is closed until it chooses a plan; the head sees the
 * invoice and its status on «Оплата»; the main administrator (from the portal, a support access) sets the
 * requisites and marks the invoice paid — the module opens, the head gets a letter. Payment is enforced here as in
 * production. Against a local Postgres only; every person and company is fictional.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_billing_e2e';

describe('projects — the own payment', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let mailDir = '';
  let privateKey: CryptoKey;
  const http = () => request(app.getHttpServer());
  const password = 'Vyhadanyi-parol-2026';

  const lastLink = (to: string, page: string) => {
    for (const f of readdirSync(mailDir).sort().reverse()) {
      const text = readFileSync(join(mailDir, f), 'utf8')
        .replace(/=\r?\n/g, '')
        .replace(/=3D/g, '=');
      if (!text.includes(`To: ${to}`)) continue;
      const m = new RegExp(`/projects/${page}\\?token=([A-Za-z0-9_-]{43})`).exec(text);
      if (m) return m[1]!;
    }
    throw new Error(`немає листа ${page} для ${to}`);
  };
  const subjectsTo = (to: string) =>
    readdirSync(mailDir)
      .map((f) => readFileSync(join(mailDir, f), 'utf8'))
      .filter((t) => t.includes(`To: ${to}`))
      .map((t) => /^Subject: (.*)$/m.exec(t)?.[1] ?? '');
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
    process.env['ENFORCE_PAYMENT'] = 'true';
    mailDir = mkdtempSync(join(tmpdir(), 'projects-billing-mail-'));
    process.env['MAIL_DIR'] = mailDir;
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
    // the main administrator of the module (the command line invites him)
    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    await raw.query(
      `INSERT INTO access_invitations (email, role, legal_entity_id, expires_at)
       VALUES ('main-admin@example.com', 'ADMIN', NULL, now() + interval '14 days')`,
    );
    await raw.end();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let head = '';
  let adminCookie = '';
  let invoiceId = '';

  /** The main administrator comes from the portal with a support access to the company. */
  const adminTicket = () =>
    new SignJWT({
      typ: 'sso',
      email: 'main-admin@example.com',
      name: 'Головний Адміністратор',
      role: 'ADMIN',
      company: { code: '40000077', name: 'ТОВ «Сама по собі»' },
      next: '/projects/',
      support: { reason: 'Налаштування оплати модуля', until: Math.floor(Date.now() / 1000) + 600 },
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
      .setSubject('99999999-9999-4999-8999-999999999999')
      .setIssuer('mr-identity')
      .setAudience('projects')
      .setJti(crypto.randomUUID())
      .setExpirationTime('60s')
      .sign(privateKey);

  it('a company registered here is closed until its head chooses a plan', async () => {
    if (!pgAvailable) return;
    await http()
      .post('/api/auth/signup')
      .send({
        companyName: 'ТОВ «Сама по собі»',
        edrpou: '40000077',
        fullName: 'Ірина Умовна',
        email: 'irina@example.com',
        password,
      })
      .expect(202);
    await http()
      .post('/api/auth/signup/confirm')
      .send({ token: lastLink('irina@example.com', 'signup/confirm') })
      .expect(200);
    const first = await http().post('/api/auth/login').send({ email: 'irina@example.com', password }).expect(200);
    const setup = await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(200);
    const secret = (setup.body.secret as string).replace(/\s/g, '');
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: first.body.ticket, code: hotp(base32Decode(secret), totpStep()) })
      .expect(200);
    head = cookieOf(enabled);

    const closed = await http().get('/api/projects').set('Cookie', head).expect(402);
    expect(closed.body.code).toBe('PLAN_REQUIRED');
    await http().get('/api/auth/session').set('Cookie', head).expect(200);
    const page = await http().get('/api/billing').set('Cookie', head).expect(200);
    expect(page.body).toMatchObject({ required: true, state: 'NONE', canManage: true, sellerReady: false });
    expect(page.body.plans.map((p: { plan: string }) => p.plan)).toEqual(['MONTHLY', 'YEARLY', 'ENTERPRISE']);
    // no price yet — the plan is not offered
    await http().post('/api/billing/plan').set('Cookie', head).send({ plan: 'MONTHLY' }).expect(400);
  });

  it('the main administrator sets the requisites and the prices; only he may', async () => {
    if (!pgAvailable) return;
    const sso = await http()
      .get(`/api/auth/sso?ticket=${await adminTicket()}`)
      .expect(302);
    adminCookie = cookieOf(sso);
    expect(adminCookie).not.toBe('');
    await http().get('/api/billing/vendor/settings').set('Cookie', head).expect(403);
    // a support access is read-only everywhere else
    await http().post('/api/projects').set('Cookie', adminCookie).send({ name: 'X', key: 'XX' }).expect(403);
    const settings = await http()
      .put('/api/billing/vendor/settings')
      .set('Cookie', adminCookie)
      .send({
        seller: {
          name: 'ФОП Вигаданий Продавець',
          code: '1234567890',
          ipn: '',
          address: 'м. Вигадане, вул. Умовна, 1',
          iban: 'UA21 3223 1300 0002 6007 2335 6600 1',
          bank: 'АТ «Умовний банк»',
          phone: '',
          email: 'seller@example.com',
          taxNote: 'Платник єдиного податку 3 групи',
          vatPayer: false,
          signerName: 'Вигаданий П.',
          signerPosition: 'ФОП',
        },
        monthlyPrice: 990,
        yearlyPrice: 9900,
        serviceName: '',
        invoicePrefix: 'КП',
        dueDays: 5,
        trialDays: 14,
      })
      .expect(200);
    expect(settings.body).toMatchObject({ ready: true, monthlyPrice: 990 });
    expect(settings.body.seller.iban).toBe('UA213223130000026007233566001');
    const companies = await http().get('/api/billing/vendor/companies').set('Cookie', adminCookie).expect(200);
    expect(companies.body).toEqual([
      expect.objectContaining({ edrpou: '40000077', source: 'self', billingRequired: true, state: 'NONE' }),
    ]);
  });

  it('the plan opens the module for the free period and brings an invoice the head sees', async () => {
    if (!pgAvailable) return;
    const chosen = await http().post('/api/billing/plan').set('Cookie', head).send({ plan: 'MONTHLY' }).expect(200);
    expect(chosen.body).toMatchObject({ state: 'TRIAL', plan: 'MONTHLY', daysLeft: 14 });
    expect(chosen.body.invoices).toHaveLength(1);
    const inv = chosen.body.invoices[0];
    invoiceId = inv.id;
    expect(inv).toMatchObject({ status: 'ISSUED', total: 990, vatAmount: 0, overdue: false, paidAt: null });
    expect(inv.number).toMatch(/^КП-\d{4}-0001$/);
    await http().get('/api/projects').set('Cookie', head).expect(200);
    // the head and the seller got the letters (the number and the amount only)
    expect(subjectsTo('irina@example.com').some((s) => s.includes('=?UTF-8') || s.includes('Рахунок'))).toBe(true);
    expect(subjectsTo('seller@example.com').length).toBe(1);
    const pdf = await http().get(`/api/billing/invoices/${invoiceId}/pdf`).set('Cookie', head).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['cache-control']).toBe('no-store');
    // the next invoice while one waits — the same one
    const renew = await http().post('/api/billing/renew').set('Cookie', head).expect(200);
    expect(renew.body.id).toBe(invoiceId);
  });

  it('the free period over and nothing paid — closed, only «Оплата» opens', async () => {
    if (!pgAvailable) return;
    const companyId = (await http().get('/api/billing/vendor/companies').set('Cookie', adminCookie)).body[0]
      .legalEntityId as string;
    await http()
      .post(`/api/billing/vendor/companies/${companyId}/trial`)
      .set('Cookie', adminCookie)
      .send({ until: '2020-01-01' })
      .expect(200);
    const closed = await http().get('/api/projects').set('Cookie', head).expect(402);
    expect(closed.body.code).toBe('SUBSCRIPTION_EXPIRED');
    const page = await http().get('/api/billing').set('Cookie', head).expect(200);
    expect(page.body.state).toBe('EXPIRED');
  });

  it('the administrator marks the invoice paid: the module opens, «Оплата» shows it paid', async () => {
    if (!pgAvailable) return;
    await http().post(`/api/billing/vendor/invoices/${invoiceId}/paid`).set('Cookie', head).send({}).expect(403);
    const paid = await http()
      .post(`/api/billing/vendor/invoices/${invoiceId}/paid`)
      .set('Cookie', adminCookie)
      .send({})
      .expect(200);
    expect(paid.body.status).toBe('PAID');
    await http().get('/api/projects').set('Cookie', head).expect(200);
    const page = await http().get('/api/billing').set('Cookie', head).expect(200);
    expect(page.body.state).toBe('ACTIVE');
    expect(page.body.invoices[0]).toMatchObject({ id: invoiceId, status: 'PAID' });
    expect(page.body.paidUntil).toBe(page.body.invoices[0].periodTo);
    // paid once only
    await http().post(`/api/billing/vendor/invoices/${invoiceId}/paid`).set('Cookie', adminCookie).send({}).expect(400);
    expect(subjectsTo('irina@example.com').length).toBeGreaterThanOrEqual(3);
  });

  it('a company of the portal is not closed by the payment here; the administrator may switch it over', async () => {
    if (!pgAvailable) return;
    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    const { rows } = await raw.query<{ id: string }>(
      `INSERT INTO legal_entities (edrpou, name) VALUES ('40000088', 'ТОВ «З порталу»') RETURNING id`,
    );
    await raw.end();
    const row = await http()
      .put(`/api/billing/vendor/companies/${rows[0]!.id}/required`)
      .set('Cookie', adminCookie)
      .send({ required: true })
      .expect(200);
    expect(row.body).toMatchObject({ billingRequired: true, state: 'NONE' });
    expect(row.body.billingSince).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const off = await http()
      .put(`/api/billing/vendor/companies/${rows[0]!.id}/required`)
      .set('Cookie', adminCookie)
      .send({ required: false })
      .expect(200);
    expect(off.body.billingRequired).toBe(false);
  });
});
