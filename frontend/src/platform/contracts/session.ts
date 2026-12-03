/**
 * The session shared by all applications of one domain.
 * The identity service signs a JWT (ES256) and puts it into an httpOnly cookie for the whole domain (Path=/);
 * every application checks the signature locally with the public key from JWKS — no application but the
 * identity service can issue a session.
 */

/** Who signs the sessions and for whom they are. */
export const SESSION_ISSUER = 'mr-identity';
export const SESSION_AUDIENCE = 'mr-apps';
export const SESSION_ALGORITHM = 'ES256';

/** The public keys of the identity service (on the shared domain). */
export const JWKS_PATH = '/api/auth/.well-known/jwks.json';

/** The identity endpoints under a base: the identity service itself (/api/auth) or the portal API (/api/portal/auth). */
export function authPathsAt(base: string) {
  return {
    login: `${base}/login`,
    session: `${base}/session`,
    logout: `${base}/logout`,
    changePassword: `${base}/change-password`,
    /** GET …/:token — who the link from a letter is for; POST — a new password by it. */
    passwordReset: `${base}/password-reset`,
    /** The second step of the sign-in: the code from the app (or a recovery code) for the ticket. */
    loginCode: `${base}/login/code`,
    /** The first sign-in of a role that needs the code: a new secret (QR) for the ticket… */
    loginSetup: `${base}/login/setup`,
    /** …and the first code from the app turns it on and signs in. */
    loginEnable: `${base}/login/enable`,
    /**
     * The code of one's own account (any application): GET — on or off; POST …/setup (password) → QR,
     * …/enable (code) → recovery codes, …/recovery-codes and …/disable (password + code).
     */
    mfa: `${base}/mfa`,
    /** GET — what the account may open in every module right now (ModuleAccess[]). */
    access: `${base}/access`,
  };
}

export type AuthPaths = ReturnType<typeof authPathsAt>;

/** The identity service on the shared domain — the applications call it directly. */
export const AUTH_PATHS = authPathsAt('/api/auth');

/**
 * The portal calls only its own API: it signs in to the identity service on the server side, passes the session
 * cookie back and adds what the portal needs (the state of every module).
 */
export const PORTAL_AUTH_BASE = '/api/portal/auth';
export const PORTAL_AUTH_PATHS = authPathsAt(PORTAL_AUTH_BASE);

/**
 * The answer of the sign-in when the password was right but one more step is needed:
 * CODE — the code from the authenticator app, SETUP — the app is to be set up first.
 * No session is issued until then; the ticket lives a few minutes and is good only for that step.
 */
export interface LoginChallenge {
  twoFactor: 'CODE' | 'SETUP';
  ticket: string;
  expiresAt: string;
}

export const isLoginChallenge = (x: unknown): x is LoginChallenge =>
  !!x && typeof x === 'object' && 'twoFactor' in x && 'ticket' in x;

/** A new secret for the authenticator app: the QR code as a grid of cells («1» — dark) and as text. */
export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qr: { size: number; cells: string };
}

/** Is the code from the app on for one's own account (GET AUTH_PATHS.mfa). */
export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  /** The role cannot sign in without it. */
  required: boolean;
  recoveryLeft: number;
}

/** New recovery codes (shown once) with the status after the change. */
export interface TwoFactorCodes {
  recoveryCodes: string[];
  status: TwoFactorStatus;
}

/** The code from the app is on: the recovery codes are shown once. */
export interface TwoFactorEnabled<U = SessionUser> {
  user: U;
  recoveryCodes: string[];
}

/**
 * The ticket the portal gives a module for one sign-in (SSO): ES256, signed with the ticket key of the portal (its
 * own key, kept apart from the session key — in Cloud KMS in production), for one module (`aud`), valid for a
 * minute and once (`jti`). The module checks it with the public key pinned in its own settings
 * (PORTAL_TICKET_JWKS) — never with keys the portal hands out at the moment of the sign-in.
 *
 * The ticket says only WHO signed in to the portal (with the password and the code). WHAT the person may do in a
 * module is decided by the module itself: an account of the module, invited by the administrator of the company
 * there; the role and the company of the ticket never create or widen an account of a module.
 */
export interface SsoTicketClaims {
  typ: 'sso';
  sub: string;
  email: string;
  name: string;
  role: string;
  /** The company of the account in the portal: ЄДРПОУ and name (an invitation of a module must match it). */
  company: { code: string; name: string } | null;
  /** Where to go in the module after it (a path on the domain, /oblik/…). */
  next: string;
  /**
   * The support access of the main administrator of the portal to a company that is not his: why and until when
   * (seconds). The module opens it read-only, until that time at the latest, and shows it in its journal.
   */
  support?: SupportGrant | null;
  /**
   * The module is open only until this time (seconds) — the temporary access of the vendor after a missed payment
   * (TEMPORARY_ACCESS_HOURS). The module ends its session then, however active the person is.
   */
  accessUntil?: number | null;
  jti: string;
  iss?: string;
  aud?: string | string[];
  exp?: number;
}

/** The support access of the main administrator: the reason (shown to the company) and the end (seconds). */
export interface SupportGrant {
  reason: string;
  until: number;
}

/** How long a support access lasts at most, minutes (the module caps a longer one). */
export const SUPPORT_ACCESS_MINUTES = 60;
/** The reason of a support access: from 10 to 300 characters. */
export const SUPPORT_REASON_MIN = 10;
export const SUPPORT_REASON_MAX = 300;

/** A support grant as a module accepts it: a real reason, not over, never longer than SUPPORT_ACCESS_MINUTES. */
export function acceptSupportGrant(
  grant: SupportGrant | null | undefined,
  now = Math.floor(Date.now() / 1000),
): SupportGrant | null {
  if (!grant || typeof grant.reason !== 'string' || typeof grant.until !== 'number') return null;
  const reason = grant.reason.trim();
  if (reason.length < SUPPORT_REASON_MIN || reason.length > SUPPORT_REASON_MAX || grant.until <= now) return null;
  return { reason, until: Math.min(grant.until, now + SUPPORT_ACCESS_MINUTES * 60) };
}

/** The temporary access the vendor gives a company after a missed payment, hours. */
export const TEMPORARY_ACCESS_HOURS = 8;

/**
 * The end of the temporary access in a ticket as a module accepts it: a time still ahead, never further than
 * TEMPORARY_ACCESS_HOURS; null — no limit (the module is paid).
 */
export function acceptAccessUntil(until: unknown, now = Math.floor(Date.now() / 1000)): number | null {
  if (typeof until !== 'number' || !Number.isFinite(until) || until <= now) return null;
  return Math.min(Math.floor(until), now + TEMPORARY_ACCESS_HOURS * 3600);
}

export const SSO_TICKET_TYPE = 'sso';
/** How long a ticket lives, seconds — it is used at once by the redirect. */
export const SSO_TICKET_SECONDS = 60;
/** Where a module takes the ticket (on its own path of the domain). */
export const SSO_PATH = 'api/auth/sso';

/** The sign-in page of the portal; `next` — where to return after it. */
export const LOGIN_PAGE = '/login';

/** The claims of the session token. */
export interface SessionClaims {
  /** The user id. */
  sub: string;
  role: string;
  /** The legal entity of the account; null — the main administrator (all) or not assigned yet. */
  ent: string | null;
  /** The applications the account may open (AppId). */
  mods: string[];
  /** The credentials version: a password change or a lockout ends the old sessions. */
  ver: number;
  /** When the session started (seconds) — the absolute limit of a session. */
  sst: number;
  iss?: string;
  aud?: string | string[];
  iat?: number;
  exp?: number;
}

/** The answer of GET /api/auth/session as the applications use it. */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  legalEntityId: string | null;
  modules?: string[];
  /** «п. Галино» — the greeting in the vocative. */
  address?: string;
  mustChangePassword: boolean;
}

/** The error code an application answers with when the account has no access to it. */
export const MODULE_NOT_CONNECTED = 'MODULE_NOT_CONNECTED';

/** The error code of a module whose use is not paid (a debt for the system): the module is closed, the sign-in is not. */
export const BILLING_DEBT = 'BILLING_DEBT';

/** `next` of a module: a path inside the module (/oblik/…), otherwise the module's start — never another site. */
export function safeNextPath(next: string | null | undefined, within: string, fallback: string): string {
  return typeof next === 'string' && next.startsWith(within) && !next.includes('//') && !next.includes('\\')
    ? next
    : fallback;
}

// ── the portal asking a module itself ──────────────────────────────────────────────────────────────
/**
 * The portal asks a module itself (not on behalf of a person): read-only data the main administrator of the
 * portal checks — for now whether the companies signed the offer of «Військовий облік».
 *
 * The request carries `Authorization: Bearer <service token>`: a JWT ES256 signed with the same ticket key of
 * the portal the modules already pin (PORTAL_TICKET_JWKS), `typ: 'svc'`, `aud` — the module, `scope` — what may be
 * read, at most SERVICE_TOKEN_SECONDS. A module never takes a person's session or SSO ticket for this.
 */

export const SERVICE_TOKEN_TYPE = 'svc';
export const SERVICE_TOKEN_SECONDS = 60;
/** Who asks — always the portal. */
export const SERVICE_SUBJECT = 'portal';

export const SERVICE_SCOPES = {
  /** The acceptance of the offer by the companies and the signed documents. */
  offers: 'offers:read',
} as const;
export type ServiceScope = (typeof SERVICE_SCOPES)[keyof typeof SERVICE_SCOPES];

export interface ServiceTokenClaims {
  iss: typeof SESSION_ISSUER;
  sub: typeof SERVICE_SUBJECT;
  aud: string;
  typ: typeof SERVICE_TOKEN_TYPE;
  scope: ServiceScope;
  iat: number;
  exp: number;
  jti: string;
}

/**
 * The claims of a service token a module accepts: the type, the issuer, this module, the scope, not expired and
 * not longer than SERVICE_TOKEN_SECONDS (the signature is checked before, with the pinned key).
 */
export function acceptServiceToken(
  claims: Partial<ServiceTokenClaims> & { aud?: string | string[] },
  module: string,
  scope: ServiceScope,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return (
    claims.typ === SERVICE_TOKEN_TYPE &&
    claims.iss === SESSION_ISSUER &&
    claims.sub === SERVICE_SUBJECT &&
    audience.includes(module) &&
    claims.scope === scope &&
    typeof claims.exp === 'number' &&
    claims.exp > now &&
    typeof claims.iat === 'number' &&
    claims.exp - claims.iat <= SERVICE_TOKEN_SECONDS &&
    claims.iat <= now + 30
  );
}

/** GET /api/integration/offers?codes=… — the offer of the module for these companies (by ЄДРПОУ). */
export interface ModuleOffersAnswer {
  module: string;
  /** The edition in force: a company that signed an older one signs again. */
  currentVersion: string;
  companies: ModuleOfferStatus[];
}

export interface ModuleOfferStatus {
  code: string;
  /** The company is in the module at all. */
  known: boolean;
  /** The edition the head signed; null — never signed. */
  version: string | null;
  /** The edition in force is signed. */
  signed: boolean;
  signedAt: string | null;
  /** From the KEP certificate. */
  signerName: string;
  kepLevel: string | null;
  /** The signed document and its signature can be downloaded (GET /api/integration/offers/:code/document|signature). */
  hasFiles: boolean;
}

/** What of a signed offer can be downloaded: the text the head signed and his signature (CMS, .p7s). */
export const OFFER_FILE_KINDS = ['document', 'signature'] as const;
export type OfferFileKind = (typeof OFFER_FILE_KINDS)[number];
