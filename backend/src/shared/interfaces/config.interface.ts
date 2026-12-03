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
}
