import 'reflect-metadata';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import pg from 'pg';
import request from 'supertest';

/**
 * A stage without mail (SIGNUP_CONFIRM_EMAIL=false): the company and its head appear at once, no letter is written,
 * the next step is the first sign-in (the code from the phone). Against a local Postgres only; everyone is fictional.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_signup_direct_e2e';

describe('projects — the sign-up without a letter (stage)', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let mailDir = '';
  const http = () => request(app.getHttpServer());
  const password = 'Vyhadanyi-parol-2026';
  const form = {
    companyName: 'ТОВ «Вигадана»',
    edrpou: '40000001',
    fullName: 'Олена Вигадана',
    email: 'Head@Example.com',
    password,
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
    process.env['DATABASE_URL'] = `${BASE}/${DB}`;
    process.env['DB_MIGRATIONS_RUN'] = 'true';
    process.env['SIGNUP_CONFIRM_EMAIL'] = 'false';
    mailDir = mkdtempSync(join(tmpdir(), 'projects-direct-mail-'));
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
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    delete process.env['SIGNUP_CONFIRM_EMAIL'];
  });

  it('the account is made at once; the first sign-in sets up the code; no letter', async () => {
    if (!pgAvailable) return;
    const done = await http().post('/api/auth/signup').send(form).expect(202);
    expect(done.body).toMatchObject({ confirmed: true, email: 'head@example.com' });
    expect(done.body.message).toMatch(/зареєстровано/);
    const first = await http().post('/api/auth/login').send({ email: 'head@example.com', password }).expect(200);
    expect(first.body.twoFactor).toBe('SETUP');
    expect(readdirSync(mailDir)).toHaveLength(0);
  });

  it('a taken email or company is said openly (nothing to send a letter to)', async () => {
    if (!pgAvailable) return;
    const email = await http()
      .post('/api/auth/signup')
      .send({ ...form, edrpou: '40000002', companyName: 'Інша назва' })
      .expect(409);
    expect(email.body.message).toMatch(/email уже має обліковий запис/);
    const company = await http()
      .post('/api/auth/signup')
      .send({ ...form, email: 'other-head@example.com' })
      .expect(409);
    expect(company.body.message).toMatch(/уже зареєстрована/);
    await http().post('/api/auth/login').send({ email: 'other-head@example.com', password }).expect(401);
  });
});
