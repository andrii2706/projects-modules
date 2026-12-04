import 'reflect-metadata';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as asn1js from 'asn1js';
import cookieParser from 'cookie-parser';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import pg from 'pg';
import * as pkijs from 'pkijs';
import request from 'supertest';
import { base32Decode, hotp, totpStep } from './auth/utils/totp.utils.js';

/**
 * The public offer: a company registered here works only after its head signs the statement of acceptance with KEP
 * (KEP_VERIFIER=basic — the structure and the ECDSA signature; a self-signed test certificate of a fictional
 * person); then the portal reads who signed it with its service token. Against a local Postgres only.
 */
const BASE = process.env['TEST_PG'] ?? 'postgres://postgres:postgres@localhost:5432';
const DB = 'projects_offer_e2e';
const HEAD_NAME = 'Умовна Ірина Тестівна';

/** A detached CAdES (.p7s, DER) of `doc` by a self-signed ECDSA certificate of `commonName` — test only. */
async function sign(doc: Buffer, commonName: string): Promise<string> {
  const crypto = pkijs.getCrypto(true);
  const keys = (await crypto.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const cert = new pkijs.Certificate();
  cert.version = 2;
  cert.serialNumber = new asn1js.Integer({ value: 77 });
  const name = (value: string) =>
    new pkijs.AttributeTypeAndValue({ type: '2.5.4.3', value: new asn1js.Utf8String({ value }) });
  cert.issuer.typesAndValues.push(name('Тестовий надавач'));
  cert.subject.typesAndValues.push(name(commonName));
  cert.notBefore.value = new Date(Date.now() - 86_400_000);
  cert.notAfter.value = new Date(Date.now() + 86_400_000);
  await cert.subjectPublicKeyInfo.importKey(keys.publicKey);
  await cert.sign(keys.privateKey, 'SHA-256');
  const digest = await crypto.digest({ name: 'SHA-256' }, new Uint8Array(doc));
  const sd = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({ eContentType: '1.2.840.113549.1.7.1' }),
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({ issuer: cert.issuer, serialNumber: cert.serialNumber }),
        signedAttrs: new pkijs.SignedAndUnsignedAttributes({
          type: 0,
          attributes: [
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.3',
              values: [new asn1js.ObjectIdentifier({ value: '1.2.840.113549.1.7.1' })],
            }),
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.4',
              values: [new asn1js.OctetString({ valueHex: digest })],
            }),
          ],
        }),
      }),
    ],
    certificates: [cert],
  });
  await sd.sign(keys.privateKey, 0, 'SHA-256', new Uint8Array(doc));
  const ci = new pkijs.ContentInfo({ contentType: '1.2.840.113549.1.7.2', content: sd.toSchema(true) });
  return Buffer.from(ci.toSchema().toBER(false)).toString('base64');
}

describe('projects — the public offer', () => {
  let app: INestApplication;
  let pgAvailable = true;
  let mailDir = '';
  let privateKey: CryptoKey;
  let head = '';
  let document = '';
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
  const cookieOf = (res: request.Response) =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? [])
      .find((c) => c.startsWith('mr_projects='))
      ?.split(';')[0] ?? '';

  /** The portal asks by itself: a service token signed with its ticket key. */
  const serviceToken = (audience = 'projects') =>
    new SignJWT({ typ: 'svc', scope: 'offers:read' })
      .setProtectedHeader({ alg: 'ES256', kid: 'portal-1' })
      .setSubject('portal')
      .setIssuer('mr-identity')
      .setAudience(audience)
      .setIssuedAt()
      .setJti(crypto.randomUUID())
      .setExpirationTime('60s')
      .sign(privateKey);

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
    process.env['KEP_VERIFIER'] = 'basic';
    mailDir = mkdtempSync(join(tmpdir(), 'projects-offer-mail-'));
    process.env['MAIL_DIR'] = mailDir;
    // the refusals below (a stranger's key, no service token) are on purpose — not failures of the test
    Logger.overrideLogger(['error']);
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

  it('a company registered here sees only the offer until its head signs it', async () => {
    if (!pgAvailable) return;
    await http()
      .post('/api/auth/signup')
      .send({
        companyName: 'ТОВ «Умовна оферта»',
        edrpou: '40000055',
        fullName: HEAD_NAME,
        email: 'iryna@example.com',
        password,
      })
      .expect(202);
    await http()
      .post('/api/auth/signup/confirm')
      .send({ token: lastLink('iryna@example.com', 'signup/confirm') })
      .expect(200);
    const first = await http().post('/api/auth/login').send({ email: 'iryna@example.com', password }).expect(200);
    const setup = await http().post('/api/auth/login/setup').send({ ticket: first.body.ticket }).expect(200);
    const secret = (setup.body.secret as string).replace(/\s/g, '');
    const enabled = await http()
      .post('/api/auth/login/enable')
      .send({ ticket: first.body.ticket, code: hotp(base32Decode(secret), totpStep()) })
      .expect(200);
    head = cookieOf(enabled);

    const session = await http().get('/api/auth/session').set('Cookie', head).expect(200);
    expect(session.body.user).toMatchObject({ role: 'DIRECTOR', termsAccepted: false });
    const closed = await http().get('/api/projects').set('Cookie', head).expect(403);
    expect(closed.body.code).toBe('TERMS_REQUIRED');
    // the payment waits for the offer too
    expect((await http().get('/api/billing').set('Cookie', head).expect(403)).body.code).toBe('TERMS_REQUIRED');

    // the text is public
    const terms = await http().get('/api/terms').expect(200);
    expect(terms.body.title).toContain('«Керування проєктами»');
    expect(terms.body.sections.length).toBeGreaterThan(5);
    const status = await http().get('/api/terms/status').set('Cookie', head).expect(200);
    expect(status.body).toMatchObject({
      required: true,
      signed: false,
      canSign: true,
      entityName: 'ТОВ «Умовна оферта»',
    });
  });

  it('the statement names the head; a signature of another person is refused', async () => {
    if (!pgAvailable) return;
    const bad = await http()
      .post('/api/terms/document')
      .set('Cookie', head)
      .send({ headName: 'Ірина', headPosition: 'Директор' })
      .expect(400);
    expect(bad.body.errors[0].field).toBe('headName');
    const doc = await http()
      .post('/api/terms/document')
      .set('Cookie', head)
      .send({ headName: HEAD_NAME, headPosition: 'Директор', address: 'м. Умовне, вул. Тестова, 1' })
      .expect(201);
    document = doc.body.id as string;
    const text = Buffer.from(doc.body.content as string, 'base64');
    expect(text.toString('utf8')).toContain(`В особі керівника: Директор ${HEAD_NAME}`);

    const stranger = await http()
      .post(`/api/terms/document/${document}/sign`)
      .set('Cookie', head)
      .send({ signature: await sign(text, 'Сторонній Петро Петрович') })
      .expect(400);
    expect(stranger.body.message).toContain('Оферту підписує керівник');
    // a signature of another document
    await http()
      .post(`/api/terms/document/${document}/sign`)
      .set('Cookie', head)
      .send({ signature: await sign(Buffer.from('інший текст'), HEAD_NAME) })
      .expect(400);

    const signed = await http()
      .post(`/api/terms/document/${document}/sign`)
      .set('Cookie', head)
      .send({ signature: await sign(text, HEAD_NAME) })
      .expect(200);
    expect(signed.body).toMatchObject({ signed: true, signerName: HEAD_NAME });
    const session = await http().get('/api/auth/session').set('Cookie', head).expect(200);
    expect(session.body.user.termsAccepted).toBe(true);
    await http().get('/api/projects').set('Cookie', head).expect(200);
  });

  it('the portal reads who signed the offer — with its service token only', async () => {
    if (!pgAvailable) return;
    await http().get('/api/integration/offers?codes=40000055').expect(401);
    await http()
      .get('/api/integration/offers?codes=40000055')
      .set('Authorization', `Bearer ${await serviceToken('kadry')}`)
      .expect(401);
    const auth = { Authorization: `Bearer ${await serviceToken()}` };
    await http().get('/api/integration/offers?codes=123').set(auth).expect(400);
    const answer = await http().get('/api/integration/offers?codes=40000055,49999999').set(auth).expect(200);
    expect(answer.body.module).toBe('projects');
    expect(answer.body.companies).toEqual([
      expect.objectContaining({ code: '40000055', known: true, signed: true, signerName: HEAD_NAME, hasFiles: true }),
      expect.objectContaining({ code: '49999999', known: false, signed: false, hasFiles: false }),
    ]);
    const text = await http().get('/api/integration/offers/40000055/document').set(auth).expect(200);
    expect(String(text.headers['content-type'])).toContain('text/plain');
    expect(text.text).toContain('ЗАЯВА ПРО ПРИЙНЯТТЯ (АКЦЕПТ) ПУБЛІЧНОЇ ОФЕРТИ');
    const p7s = await http()
      .get('/api/integration/offers/40000055/signature')
      .set(auth)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((p7s.body as Buffer)[0]).toBe(0x30);
    await http().get('/api/integration/offers/49999999/document').set(auth).expect(404);
    await http().get('/api/integration/offers/40000055/other').set(auth).expect(400);
  });
});
