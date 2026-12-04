/** This module in the tickets of the portal (`aud`) and in its own sessions. */
export const THIS_MODULE = 'projects';
/** Where this module lives on the domain. */
export const MODULE_BASE = '/projects/';
/** The page of this module that sends the user to the portal sign-in. */
export const SIGN_IN_PAGE = '/projects/signin';
/** The session slides: a request after this many minutes gets a fresh cookie with the same start. */
export const SESSION_REFRESH_MINUTES = 5;
/** Locally (no PORTAL_TICKET_JWKS): the keys of the portal are fetched again after this time. */
export const JWKS_CACHE_MS = 10 * 60_000;

/**
 * A short-lived mark the sign-in page of the module sets before it goes to the portal for a ticket: the session
 * that comes back is «via the module» (its «Вийти» ends the portal too); without it — «from the portal».
 */
export const ENTRY_COOKIE = 'mr_projects_entry';

/** The roles of the people of a company in this module (the main administrator — ADMIN — by ADMIN_EMAIL or the CLI). */
export const COMPANY_ROLES = ['ENTITY_ADMIN', 'DIRECTOR', 'HR'] as const;
/** Who invites people, changes their roles and switches them off: the heads of the company. */
export const ACCESS_MANAGER_ROLES: readonly string[] = ['ENTITY_ADMIN', 'DIRECTOR'];
export const ADMIN_ROLE = 'ADMIN';
/**
 * The main administrator has no company: he sees every one of them (as in «Військовий облік»). A page that works
 * inside one company (its people, its dashboard, a new project) names it by this header of the request; without
 * it the lists hold every company.
 */
export const COMPANY_HEADER = 'x-company-id';
/** The answer when a page of one company is asked by the main administrator without naming the company. */
export const COMPANY_REQUIRED = 'COMPANY_REQUIRED';
export const COMPANY_REQUIRED_MESSAGE = 'Оберіть компанію';
/** A temporary password the main administrator issues works so many hours (then he issues a new one). */
export const TEMPORARY_PASSWORD_HOURS = 72;
/** An invitation waits so many days for the first entrance. */
export const INVITATION_DAYS = 14;
/** The support access of the main administrator — read-only: only these methods pass. */
export const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Why the entrance was refused (?reason= of the sign-in page): sso — a wrong / used / expired ticket;
 * no-access — no account and no invitation here; inactive — switched off here; company — the invitation is for
 * another company; support — the main administrator without a support access (a reason) of the portal.
 */
export const ENTRANCE_REFUSALS = ['sso', 'no-access', 'inactive', 'company', 'support'] as const;

// ── the own sign-in of this module (sold on its own, without the portal) ─────────────────────────────────────────
/** bcrypt cost of the passwords (the same as the portal). */
export const BCRYPT_ROUNDS = 12;
/** A hash compared when there is no account: a wrong email takes as long as a wrong password. */
export const DUMMY_HASH = '$2b$12$sg0EdV8pO5wGjtb/Joeq9eDudIMNI2PETAoblKGINERZjf086phK6';
export const PASSWORD_MIN_LENGTH = 12;
/** Wrong passwords (or codes) in a row lock the account for LOCKOUT_MINUTES. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const MFA_DIGITS = 6;
export const MFA_PERIOD_SECONDS = 30;
/** ±1 step — the clock of the phone may be a little off. */
export const MFA_WINDOW_STEPS = 1;
export const MFA_SECRET_BYTES = 20;
export const MFA_RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const MFA_RECOVERY_CODES = 10;
/** The name the authenticator app shows next to the codes. */
export const MFA_ISSUER = 'Керування проєктами';
/** The ticket between the password and the code (or the setting up of the code). */
export const MFA_TICKET_MINUTES = 5;
export const MFA_TICKET_AUDIENCE = 'projects-mfa';
/** The links of the letters: the confirmation of a sign-up, a new password, an invitation. */
export const SIGNUP_LINK_HOURS = 24;
export const RESET_LINK_MINUTES = 60;
/** Requests of the public pages (sign-in, sign-up, «забули пароль») from one address per window. */
export const PUBLIC_AUTH_LIMIT = 20;
export const PUBLIC_AUTH_WINDOW_MS = 10 * 60_000;
/** The role of the one who registered the company: its head (invites the others). */
export const SIGNUP_ROLE = 'DIRECTOR';
/** The same answer whatever is behind the email — nobody learns from it who has an account here. */
export const SIGNUP_SENT =
  'Ми надіслали лист на цей email — перейдіть за посиланням у ньому, щоб завершити реєстрацію.';
/** A stage without mail: the company is made at once — the page goes to the first sign-in. */
export const SIGNUP_DONE = 'Компанію зареєстровано. Увійдіть — під час першого входу налаштуєте код з телефону.';
export const RESET_SENT = 'Якщо цей email має обліковий запис, на нього прийде лист із посиланням для нового пароля.';
