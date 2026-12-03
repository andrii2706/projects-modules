import 'reflect-metadata';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import pg from 'pg';
import request from 'supertest';
import type { BankService } from './billing/bank/bank.service.js';

/**
 * The payments come from the bank by themselves: the statement (here — the files of BANK_DIR, as the bank exports
 * them) is read at 17:00 and the next morning; a payment naming the invoice pays it, a payment «за рік» without an
 * invoice pays a year, a payment for the portal is not ours, an unknown payer waits for the administrator; the
 * invoices go by mail with the PDF; Enterprise — the term agreed and paid by the number. Against a local Postgres
 * only; every person and company is fictional.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_bank_e2e';
const SELLER_IBAN = 'UA213223130000026007233566001';

describe('projects — the payments of the bank', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let mailDir = '';
  let bankDir = '';
  let privateKey: CryptoKey;
  let bank: BankService;
  const http = () => request(app.getHttpServer());
  const sql = async (text: string, values: unknown[] = []) => {
    const raw = new pg.Client({ connectionString: `${BASE}/${DB}` });
    await raw.connect();
    try {
      return (await raw.query(text, values)).rows;
    } finally {
      await raw.end();
    }
  };
  const letters = (to: string) =>
    readdirSync(mailDir)
      .map((f) => readFileSync(join(mailDir, f), 'utf8'))
      .filter((t) => t.includes(`To: ${to}`));

  /** A statement in the exchange format every bank exports (1CClientBankExchange). */
  const statement = (
    name: string,
    docs: { n: string; day: string; amount: string; code: string; payer: string; purpose: string }[],
  ) =>
    writeFileSync(
      join(bankDir, name),
      [
        '1CClientBankExchange',
        'ВерсияФормата=1.03',
        ...docs.flatMap((d) => [
          'СекцияДокумент=Платежное поручение',
          `Номер=${d.n}`,
          `Дата=${d.day}`,
          `Сумма=${d.amount}`,
          `ПлательщикКод=${d.code}`,
          `Плательщик1=${d.payer}`,
          'ПлательщикСчет=UA903052990000026007016204512',
          `ПолучательСчет=${SELLER_IBAN}`,
          'ПолучательКод=1234567890',
          `НазначениеПлатежа=${d.purpose}`,
          'КонецДокумента',
        ]),
        'КонецФайла',
      ].join('\r\n'),
    );

  const signIn = async (email: string, sub: string, over: Record<string, unknown> = {}) => {
    const ticket = await new SignJWT({
      typ: 'sso',
      email,
      name: 'Вигадана Особа',
      role: 'HR',
      company: { code: '40000077', name: 'ТОВ «Сама по собі»' },
      next: '/projects/',
      ...over,
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
      .setSubject(sub)
      .setIssuer('mr-identity')
      .setAudience('projects')
      .setJti(crypto.randomUUID())
      .setExpirationTime('60s')
      .sign(privateKey);
    const res = await http().get(`/api/auth/sso?ticket=${ticket}`);
    return (
      ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
        .find((c) => c.startsWith('mr_projects='))
        ?.split(';')[0] ?? ''
    );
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
    process.env['ENFORCE_PAYMENT'] = 'true';
    mailDir = mkdtempSync(join(tmpdir(), 'projects-bank-mail-'));
    bankDir = mkdtempSync(join(tmpdir(), 'projects-bank-statements-'));
    process.env['MAIL_DIR'] = mailDir;
    process.env['BANK_PROVIDER'] = 'dir';
    process.env['BANK_DIR'] = bankDir;
    const { AppModule } = await import('./app.module.js');
    const { BankService: Bank } = await import('./billing/bank/bank.service.js');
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
    bank = app.get(Bank);
    await sql(
      `INSERT INTO legal_entities (edrpou, name, source, billing_required, billing_since)
       VALUES ('40000077', 'ТОВ «Сама по собі»', 'self', true, CURRENT_DATE)`,
    );
    for (const [email, role, edrpou] of [
      ['irina@example.com', 'DIRECTOR', '40000077'],
      ['boss@example.com', 'ADMIN', null],
    ]) {
      await sql(
        `INSERT INTO access_invitations (email, role, legal_entity_id, expires_at)
         VALUES ($1, $2, (SELECT id FROM legal_entities WHERE edrpou = $3), now() + interval '14 days')`,
        [email, role, edrpou],
      );
    }
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let head = '';
  let boss = '';
  let first = '';
  let companyId = '';

  it('the plan brings the invoice by mail with its PDF; the head sends it to the accountant', async () => {
    if (!pgAvailable) return;
    head = await signIn('irina@example.com', '11111111-1111-4111-8111-111111111111');
    boss = await signIn('boss@example.com', '99999999-9999-4999-8999-999999999999', {
      support: { reason: 'Налаштування оплати модуля', until: Math.floor(Date.now() / 1000) + 600 },
    });
    await http()
      .put('/api/billing/vendor/settings')
      .set('Cookie', boss)
      .send({
        seller: {
          name: 'ФОП Вигаданий Продавець',
          code: '1234567890',
          ipn: '',
          address: 'м. Вигадане, вул. Умовна, 1',
          iban: SELLER_IBAN,
          bank: 'АТ «Умовний банк»',
          phone: '',
          email: '',
          taxNote: '',
          vatPayer: false,
          signerName: '',
          signerPosition: '',
        },
        monthlyPrice: 990,
        yearlyPrice: 9900,
        serviceName: '',
        invoicePrefix: 'КП',
        dueDays: 5,
        trialDays: 14,
      })
      .expect(200);
    const chosen = await http().post('/api/billing/plan').set('Cookie', head).send({ plan: 'MONTHLY' }).expect(200);
    first = chosen.body.invoices[0].number as string;
    expect(chosen.body.invoices[0].sentAt).not.toBeNull();
    const mail = letters('irina@example.com').join('\n');
    expect(mail).toContain('application/pdf');
    const sent = await http()
      .post(`/api/billing/invoices/${chosen.body.invoices[0].id}/send`)
      .set('Cookie', head)
      .send({ email: 'Accountant@Example.com' })
      .expect(200);
    expect(sent.body.sentTo).toBe(1);
    expect(letters('accountant@example.com')).toHaveLength(1);
    await http()
      .post(`/api/billing/invoices/${chosen.body.invoices[0].id}/send`)
      .set('Cookie', head)
      .send({ email: 'не email' })
      .expect(400);
    companyId = (await sql(`SELECT id FROM legal_entities WHERE edrpou = '40000077'`))[0].id as string;
  });

  it('17:00: the invoice by its number, a year without an invoice, the portal skipped, a stranger waits', async () => {
    if (!pgAvailable) return;
    statement('01-12.txt', [
      {
        n: '15',
        day: '01.12.2026',
        amount: '990.00',
        code: '40000077',
        payer: 'ТОВ «Сама по собі»',
        purpose: `Оплата за рахунком ${first}, без ПДВ`,
      },
      {
        n: '16',
        day: '01.12.2026',
        amount: '9900.00',
        code: '40000077',
        payer: 'ТОВ «Сама по собі»',
        purpose: 'Оплата доступу до ПЗ за рік, без ПДВ',
      },
      {
        n: '17',
        day: '01.12.2026',
        amount: '1200.00',
        code: '40000077',
        payer: 'ТОВ «Сама по собі»',
        purpose: 'Оплата за рахунком ОП-2026-00012',
      },
      {
        n: '18',
        day: '01.12.2026',
        amount: '500.00',
        code: '12345678',
        payer: 'ТОВ «Невідома»',
        purpose: 'за послуги',
      },
    ]);
    // Tuesday 1 December 2026, 17:05 in Kyiv
    const run = await bank.tick(new Date('2026-12-01T15:05:00Z'));
    expect(run).toMatchObject({
      slot: '2026-12-01 17',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      added: 2,
      matched: 2,
    });
    // the stranger: the payer is not among the companies that pay here — skipped as not ours
    expect(await bank.tick(new Date('2026-12-01T15:30:00Z'))).toBeNull();
    const page = await http().get('/api/billing').set('Cookie', head).expect(200);
    expect(page.body.state).toBe('ACTIVE');
    const paid = page.body.invoices.filter((i: { status: string }) => i.status === 'PAID');
    expect(paid).toHaveLength(2);
    expect(
      paid.every((i: { paidHow: string; paidAt: string }) => i.paidHow === 'bank' && i.paidAt === '2026-12-01'),
    ).toBe(true);
    const year = paid.find((i: { total: number }) => i.total === 9900);
    expect(year.plan).toBe('YEARLY');
    expect(page.body.paidUntil).toBe(year.periodTo);
    expect(letters('irina@example.com').some((t) => /=D0=9E=D0=BF=D0=BB=D0=B0=D1=82=D1=83|Оплату/.test(t))).toBe(true);
  });

  it('the next morning reads the evening again — nothing twice; a payment of a company not recognised waits', async () => {
    if (!pgAvailable) return;
    statement('01-12-evening.txt', [
      {
        n: '19',
        day: '01.12.2026',
        amount: '777.00',
        code: '40000077',
        payer: 'ТОВ «Сама по собі»',
        purpose: 'за послуги',
      },
    ]);
    const run = await bank.tick(new Date('2026-12-02T07:10:00Z'));
    expect(run).toMatchObject({
      slot: '2026-12-02 09',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      added: 1,
      unmatched: 1,
    });
    const status = await http().get('/api/billing/vendor/bank').set('Cookie', boss).expect(200);
    expect(status.body.connected).toBe(true);
    expect(status.body.unmatched).toHaveLength(1);
    const tx = status.body.unmatched[0];
    expect(tx).toMatchObject({ amount: 777, companyName: 'ТОВ «Сама по собі»', legalEntityId: companyId });
    expect(tx.note).toMatch(/строк|номер/);
    // the administrator ties it: one month
    const linked = await http()
      .post(`/api/billing/vendor/bank/transactions/${tx.id}/link`)
      .set('Cookie', boss)
      .send({ legalEntityId: companyId, months: 1 })
      .expect(200);
    expect(linked.body.status).toBe('MATCHED');
    await http().post(`/api/billing/vendor/bank/transactions/${tx.id}/link`).set('Cookie', head).send({}).expect(403);
    // Saturday — nothing
    expect(await bank.tick(new Date('2026-12-05T08:00:00Z'))).toBeNull();
  });

  it('a statement file of the administrator: the same payments are not added again', async () => {
    if (!pgAvailable) return;
    const file = readFileSync(join(bankDir, '01-12.txt'));
    const res = await http()
      .post('/api/billing/vendor/bank/statement')
      .set('Cookie', boss)
      .attach('file', file, 'statement.txt')
      .expect(200);
    expect(res.body).toMatchObject({ source: 'file', added: 0 });
  });

  it('Enterprise: a request, the invoice of the administrator, paid by its number', async () => {
    if (!pgAvailable) return;
    const req = await http()
      .post('/api/billing/plan')
      .set('Cookie', head)
      .send({ plan: 'ENTERPRISE', note: 'Три юрособи, 40 людей' })
      .expect(200);
    expect(req.body.enterpriseRequestedAt).not.toBeNull();
    const rows = await http().get('/api/billing/vendor/companies').set('Cookie', boss).expect(200);
    expect(rows.body[0]).toMatchObject({ plan: 'ENTERPRISE', enterpriseNote: 'Три юрособи, 40 людей' });
    const inv = await http()
      .post(`/api/billing/vendor/companies/${companyId}/invoices`)
      .set('Cookie', boss)
      .send({ months: 6, total: 30000 })
      .expect(201);
    expect(inv.body.plan).toBe('ENTERPRISE');
    statement('03-12.txt', [
      {
        n: '20',
        day: '03.12.2026',
        amount: '30000.00',
        code: '40000077',
        payer: 'ТОВ «Сама по собі»',
        purpose: `рах ${inv.body.number}`,
      },
    ]);
    const run = await bank.tick(new Date('2026-12-03T15:00:00Z'));
    expect(run).toMatchObject({ matched: 1 });
    const page = await http().get('/api/billing').set('Cookie', head).expect(200);
    expect(page.body.invoices.find((i: { id: string }) => i.id === inv.body.id)).toMatchObject({
      status: 'PAID',
      paidHow: 'bank',
    });
  });

  it('the external tick is off while the timer of the module reads the bank', async () => {
    if (!pgAvailable) return;
    await http().post('/api/internal/bank/tick').expect(404);
  });
});
