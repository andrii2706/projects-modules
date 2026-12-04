import type { JSONWebKeySet } from 'jose';

/** Settings of the API of «Керування проєктами», read once from the environment. */
export interface AppEnv {
  port: number;
  isProduction: boolean;
  databaseUrl: string;
  /** Run the migrations at the start (locally, docker compose); in production — a job before the deployment. */
  dbMigrationsRun: boolean;
  /** HS256 key of the session of this module (only this API issues and reads it). */
  sessionSecret: Uint8Array;
  /** AES-256-GCM key of the texts in the database (descriptions of the issues, comments). */
  dataKey: Buffer;
  /**
   * The public key of the SSO tickets of the portal, pinned here (PORTAL_TICKET_JWKS): a hacked portal cannot hand
   * this module a key of its own. Required in production.
   */
  portalTicketJwks: JSONWebKeySet | null;
  /** Locally only, without PORTAL_TICKET_JWKS: where the keys of the portal are fetched. */
  portalJwksUrl: string;
  /** The entrance from the portal is on (a key of its tickets); off — the module on its own, its sign-in only. */
  portalSso: boolean;
  /**
   * The own payment of this module closes a company that works by it (not paid — only the page «Оплата» opens).
   * Always on in production; locally only with ENFORCE_PAYMENT=true.
   */
  enforcePayment: boolean;
  /**
   * The bank of the seller whose statement is read twice a working day (BANK_PROVIDER); '' — not connected (the
   * administrator uploads a statement file). dir — locally only: the statement files of BANK_DIR.
   */
  bankProvider: string;
  bankDir: string;
  /** The readings run by a timer of this process, or by POST api/internal/bank/tick (Cloud Scheduler). */
  bankTick: 'interval' | 'external';
  /** The token of the external tick (the header X-Bank-Token). */
  bankTickToken: string;
  /** A company may register itself on the sign-up page (SIGNUP_OPEN=false closes it). */
  signupOpen: boolean;
  /**
   * The sign-up is confirmed by the link of a letter (default). SIGNUP_CONFIRM_EMAIL=false — for a stage without
   * mail only: the company and its head appear at once, the page sends the person to the first sign-in.
   */
  signupConfirmEmail: boolean;
  /** ADMIN_EMAIL: the main administrator — his account is made at the start if there is none. */
  adminEmail: string;
  /** The key of the hashes of the recovery codes (derived from SESSION_SECRET). */
  recoveryPepper: string;
  cookieName: string;
  cookieSecure: boolean;
  sessionIdleMinutes: number;
  sessionMaxHours: number;
  appOrigins: string[];
  trustProxyHops: number;
  /** SMTP of the letters (smtps://user:pass@host:465); empty — locally into files (`mailDir`), in production — off. */
  smtpUrl: string;
  mailFrom: string;
  /** Locally, without SMTP: the letters are written here as .eml files instead of being sent. */
  mailDir: string;
  /** The address of the module the letters link to, with the trailing «/» (https://…/projects/). */
  appUrl: string;
  /** The notifications run by a timer of this process, or by POST api/internal/notifications/tick (Cloud Scheduler). */
  notifyTick: 'interval' | 'external';
  /** The token of the external tick (the header X-Notify-Token). */
  notifyTickToken: string;
  /** The key of the links «Відписатися» in the letters (derived from SESSION_SECRET). */
  unsubscribeKey: Buffer;
  /** How the qualified e-signature of the offer is checked ('' — not configured: the offer is not required). */
  kepVerifier: KepVerifierKind;
  /** KEP_VERIFIER=dstu: where the list of qualified providers' certificates is taken (czo.gov.ua). */
  kepCaUrl: string;
  /** …and the copy put next to the API by the deploy, used when czo.gov.ua does not answer. */
  kepCaFile: string;
  /** Certificate status (OCSP): strict — no answer means no; lax — only «revoked» refuses. */
  kepOcsp: KepOcspMode;
  /** Who must sign the offer once KEP is on: every company or only those that pay this module themselves. */
  offerRequiredFor: OfferScope;
  /** The IIT eusign.js library (own copy, e.g. /iit/eusign.js); empty — a .p7s file only. */
  signWidgetScriptUrl: string;
  /** The IIT signing widget opened in a frame (e.g. https://eu.iit.com.ua/sign-widget/v20240301/). */
  signWidgetFrameUrl: string;
}

/** dstu — jkurwa (the chain to the ЦЗО list, OCSP); basic — the structure only (local development); '' — off. */
export type KepVerifierKind = 'dstu' | 'basic' | '';
export type KepOcspMode = 'strict' | 'lax';
/** all — every company signs the offer; self — only those that pay this module themselves (billingRequired). */
export type OfferScope = 'all' | 'self';
