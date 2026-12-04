/**
 * Configuration validated at startup: a missing value stops the API with a clear message instead of a stack
 * trace from deep inside DI. Locally everything has a working default (npm run dev in the portal writes .env).
 */
import { createHash, hkdfSync, randomBytes } from 'node:crypto';
import type { JSONWebKeySet } from 'jose';
import { KEP_CA_URL_DEFAULT } from '../kep/kep.constants.js';
import type { AppEnv, KepOcspMode, KepVerifierKind, OfferScope } from '../shared/interfaces/config.interface.js';

/** Local development: a port of its own next to the portal (3401), «Військовий облік» (3400), «Облік працівників» (3402). */
const DEV_PORT = 3403;
const DEV_DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/projects';
const DEV_PORTAL_JWKS = 'http://localhost:3401/api/portal/auth/.well-known/jwks.json';
const DEV_APP_URL = 'http://localhost:8400/projects/';
/** Locally the letters are not sent — they are written here (git-ignored with the rest of storage/). */
const DEV_MAIL_DIR = 'storage/mail';
/** Local keys only: derived from this fixed text, so the data stays readable between restarts. */
const DEV_KEY_SEED = 'projects-local-development-only';

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const int = (v: string | undefined, fallback: number) => {
  const n = Number((v ?? '').trim());
  return (v ?? '').trim() && Number.isFinite(n) ? n : fallback;
};

function key32(name: string, raw: string | undefined, problems: string[]): Buffer | null {
  if (!raw) return null;
  const buf = Buffer.from(raw, 'base64');
  if (buf.length === 32) return buf;
  problems.push(
    `${name} — 32 bytes in base64 (node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")`,
  );
  return null;
}

const derived = (info: string) =>
  Buffer.from(hkdfSync('sha256', createHash('sha256').update(DEV_KEY_SEED).digest(), 'projects', info, 32));

/**
 * PORTAL_TICKET_JWKS: {"keys":[…]} with public EC P-256 keys only (npm run ticket:jwks in portal/api prints it).
 * A private key («d») here is refused — the module needs the public half only.
 */
function ticketJwksOf(raw: string | undefined, problems: string[]): JSONWebKeySet | null {
  const text = (raw ?? '').trim().replace(/^'(.*)'$/s, '$1');
  if (!text) return null;
  try {
    const jwks = JSON.parse(text) as JSONWebKeySet;
    const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
    const ok =
      keys.length > 0 &&
      keys.every((k) => k.kty === 'EC' && k.crv === 'P-256' && !!k.x && !!k.y && !('d' in k) && !!k.kid);
    if (ok) return { keys: keys.map((k) => ({ ...k, alg: 'ES256', use: 'sig' })) };
  } catch {
    /* reported below */
  }
  problems.push(
    'PORTAL_TICKET_JWKS — {"keys":[…]} with a public EC P-256 key and its kid (npm run ticket:jwks in portal/api)',
  );
  return null;
}

let cached: AppEnv | null = null;
/** One random session key per process when none is set locally (sessions end at a restart). */
let devSessionSecret: Uint8Array | null = null;

export function loadEnv(env: NodeJS.ProcessEnv = process.env): AppEnv {
  if (cached && env === process.env) return cached;
  const problems: string[] = [];
  const isProduction = env['NODE_ENV'] === 'production';

  const portRaw = (env['PORT'] ?? '').trim();
  const port = portRaw ? Number(portRaw) : isProduction ? 3000 : DEV_PORT;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) problems.push(`PORT — «${portRaw}» is not a port number`);

  const databaseUrl = env['DATABASE_URL'] || (isProduction ? '' : DEV_DATABASE_URL);
  if (!databaseUrl) problems.push('DATABASE_URL — the projects database');

  const secret = env['SESSION_SECRET'] ?? '';
  let sessionSecret: Uint8Array;
  if (secret.length >= 32) sessionSecret = new TextEncoder().encode(secret);
  else {
    if (secret || isProduction) problems.push('SESSION_SECRET — a random string of at least 32 characters');
    devSessionSecret ??= new Uint8Array(randomBytes(32));
    sessionSecret = devSessionSecret;
  }

  let dataKey = key32('DATA_ENCRYPTION_KEY', env['DATA_ENCRYPTION_KEY'], problems);
  if (isProduction && !env['DATA_ENCRYPTION_KEY']) {
    problems.push('DATA_ENCRYPTION_KEY — the encryption key of task descriptions and comments');
  }
  dataKey ??= derived('data-encryption');

  // production: the key of the tickets only from the settings of this module, never fetched from the portal;
  // without it the module works on its own (its own sign-in only, no entrance from the portal)
  const portalTicketJwks = ticketJwksOf(env['PORTAL_TICKET_JWKS'], problems);
  const portalJwksUrl = isProduction ? '' : env['PORTAL_JWKS_URL'] || DEV_PORTAL_JWKS;

  const smtpUrl = (env['SMTP_URL'] ?? '').trim();
  if (smtpUrl && !/^smtps?:\/\//.test(smtpUrl)) problems.push('SMTP_URL — smtp://… або smtps://…');
  const appUrlRaw = (env['APP_URL'] ?? '').trim() || (isProduction ? '' : DEV_APP_URL);
  if (isProduction && smtpUrl && !appUrlRaw)
    problems.push('APP_URL — the address of the module for the links in emails');
  const appUrl = appUrlRaw ? appUrlRaw.replace(/\/*$/, '/') : '';
  const notifyTick = env['NOTIFY_TICK'] === 'external' ? 'external' : 'interval';
  const notifyTickToken = (env['NOTIFY_TICK_TOKEN'] ?? '').trim();
  if (notifyTick === 'external' && notifyTickToken.length < 32) {
    problems.push('NOTIFY_TICK_TOKEN — a random string of at least 32 characters (for NOTIFY_TICK=external)');
  }

  // the main administrator of this module (signs in here with «Забули пароль?» the first time)
  const adminEmail = (env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    problems.push('ADMIN_EMAIL — the email of the main administrator, e.g. admin@company.ua');
  }

  // in production (or Cloud Run) the payment always closes the module; locally only with ENFORCE_PAYMENT=true
  const enforcePayment = isProduction || !!env['K_SERVICE'] || env['ENFORCE_PAYMENT'] === 'true';
  // the statement of the bank of the seller: read by a timer of this process, or by Cloud Scheduler (external)
  const bankProvider = (env['BANK_PROVIDER'] ?? '').trim().toLowerCase();
  if (bankProvider === 'dir' && isProduction) problems.push('BANK_PROVIDER=dir — for local testing only');
  const bankTick = env['BANK_TICK'] === 'external' ? 'external' : 'interval';
  const bankTickToken = (env['BANK_TICK_TOKEN'] ?? '').trim();
  if (bankTick === 'external' && bankTickToken.length < 32) {
    problems.push('BANK_TICK_TOKEN — a random string of at least 32 characters (for BANK_TICK=external)');
  }

  // the public offer: accepted by the KEP of the head of the company (KEP_VERIFIER empty — the offer is not required)
  const kepVerifier = (env['KEP_VERIFIER'] ?? '').trim().toLowerCase();
  if (kepVerifier !== '' && kepVerifier !== 'dstu' && kepVerifier !== 'basic') {
    problems.push('KEP_VERIFIER — dstu, basic or empty');
  } else if (kepVerifier === 'basic' && isProduction) {
    problems.push('KEP_VERIFIER=basic does not check the certificate chain — only dstu in production');
  }
  const kepOcsp = (env['KEP_OCSP'] ?? '').trim().toLowerCase() || 'strict';
  if (kepOcsp !== 'strict' && kepOcsp !== 'lax') problems.push('KEP_OCSP — strict or lax');
  const offerRequiredFor = (env['OFFER_REQUIRED_FOR'] ?? '').trim().toLowerCase() || 'self';
  if (offerRequiredFor !== 'all' && offerRequiredFor !== 'self') problems.push('OFFER_REQUIRED_FOR — self or all');
  // the IIT signing widget right on the page of the offer; empty — the head adds a .p7s made by any KEP program
  const signWidgetScriptUrl = (env['SIGN_WIDGET_SCRIPT_URL'] ?? '').trim();
  const signWidgetFrameUrl = (env['SIGN_WIDGET_FRAME_URL'] ?? '').trim();
  for (const [key, v] of [
    ['SIGN_WIDGET_SCRIPT_URL', signWidgetScriptUrl],
    ['SIGN_WIDGET_FRAME_URL', signWidgetFrameUrl],
  ] as const) {
    if (v && !/^(https:\/\/|\/)/.test(v)) problems.push(`${key} — https://… or a path from the root of the site (/…)`);
  }
  if (!!signWidgetScriptUrl !== !!signWidgetFrameUrl) {
    problems.push('SIGN_WIDGET_SCRIPT_URL and SIGN_WIDGET_FRAME_URL are set together (or both empty)');
  }

  if (problems.length) throw new Error(`Invalid configuration:\n  • ${problems.join('\n  • ')}`);
  const result: AppEnv = {
    port,
    isProduction,
    databaseUrl,
    dbMigrationsRun: env['DB_MIGRATIONS_RUN'] ? env['DB_MIGRATIONS_RUN'] === 'true' : !isProduction,
    sessionSecret,
    dataKey,
    portalTicketJwks,
    portalJwksUrl,
    portalSso: !!portalTicketJwks || !!portalJwksUrl,
    enforcePayment,
    bankProvider,
    bankDir: isProduction ? '' : (env['BANK_DIR'] ?? '').trim() || 'storage/bank',
    bankTick,
    bankTickToken,
    signupOpen: env['SIGNUP_OPEN'] ? env['SIGNUP_OPEN'] === 'true' : true,
    // a stage without mail: the account of a new company is made at once, without the letter
    signupConfirmEmail: env['SIGNUP_CONFIRM_EMAIL'] !== 'false',
    adminEmail,
    // locally without SESSION_SECRET — a fixed derived key: the recovery codes survive a restart
    recoveryPepper: (secret.length >= 32
      ? Buffer.from(hkdfSync('sha256', Buffer.from(sessionSecret), 'projects', 'mfa-recovery', 32))
      : derived('mfa-recovery')
    ).toString('hex'),
    // the portal clears this cookie at its sign-out (MODULE_SESSION_COOKIES); __Host- needs https
    cookieName: env['COOKIE_NAME'] || (isProduction ? '__Host-mr_projects' : 'mr_projects'),
    cookieSecure: env['COOKIE_SECURE'] ? env['COOKIE_SECURE'] === 'true' : isProduction,
    sessionIdleMinutes: int(env['SESSION_IDLE_MINUTES'], 30),
    sessionMaxHours: int(env['SESSION_MAX_HOURS'], 10),
    appOrigins: list(env['APP_ORIGIN']),
    trustProxyHops: int(env['TRUST_PROXY_HOPS'], 0),
    smtpUrl,
    mailFrom: (env['MAIL_FROM'] ?? '').trim() || 'Керування проєктами <noreply@localhost>',
    mailDir: isProduction ? '' : (env['MAIL_DIR'] ?? '').trim() || DEV_MAIL_DIR,
    appUrl,
    notifyTick,
    notifyTickToken,
    unsubscribeKey: Buffer.from(hkdfSync('sha256', Buffer.from(sessionSecret), 'projects', 'unsubscribe', 32)),
    kepVerifier: kepVerifier as KepVerifierKind,
    kepCaUrl: (env['KEP_CA_URL'] ?? '').trim() || KEP_CA_URL_DEFAULT,
    kepCaFile: (env['KEP_CA_FILE'] ?? '').trim() || 'assets/kep/CACertificates.p7b',
    kepOcsp: kepOcsp as KepOcspMode,
    offerRequiredFor: offerRequiredFor as OfferScope,
    signWidgetScriptUrl,
    signWidgetFrameUrl,
  };
  if (env === process.env) cached = result;
  return result;
}
