import type { SupportGrant } from './access.interface';

/** How the person came in: from the portal, or through the sign-in page of this module (sold on its own). */
export type EntryVia = 'portal' | 'login';

/** GET api/auth/session — who is signed in to this module. */
export interface ProjectsUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  legalEntityId: string | null;
  legalEntityName: string | null;
  /** Came in from the portal, or through the sign-in page of this module — decides where «Вийти» leads. */
  via: EntryVia;
  /** A support access of the main administrator from the portal (read-only, until a time); absent — none. */
  support?: SupportGrant | null;
  /** How the company works with projects — the words of the module (it | audit | legal | general). */
  industry?: string;
  /** A head chose it; otherwise the neutral words and a hint to choose. */
  industryChosen?: boolean;
  /** The company accepted the public offer in force (or it is not required); false — only the page «Оферта». */
  termsAccepted?: boolean;
}

export interface SessionView {
  user: ProjectsUser | null;
}

/** An error answer of the API (NestJS): the text and, for a form, the fields. */
export interface ApiError {
  statusCode: number;
  message: string | string[];
  errors?: { field: string; message: string }[];
}

/**
 * The steps of the sign-in page: the email and the password → the code from the app (or setting it up) → the
 * recovery codes → a new password (when the old one is temporary); blocked — signed in, but the module is closed.
 */
export type LoginStep = 'password' | 'code' | 'setup' | 'codes' | 'change' | 'blocked';

/** GET api/auth/options — what the sign-in page offers. */
export interface AuthOptions {
  /** «Увійти через портал» — the entrance from the portal is on. */
  portal: boolean;
  /** «Зареєструвати компанію». */
  signup: boolean;
}

/** The answer of the sign-up: a letter is on its way, or (a stage without mail) the account is already made. */
export interface SignupAnswer {
  message: string;
  /** The company and its head exist now — the page goes to the first sign-in with this email. */
  confirmed?: boolean;
  email?: string;
}

/** Whom an invitation link invites. */
export interface InvitationInfo {
  email: string;
  company: string;
  role: string;
}

/** The sign-up form of a company. */
export interface SignupForm {
  companyName: string;
  edrpou: string;
  fullName: string;
  email: string;
  password: string;
}

/** The state of a page opened by the link of a letter. */
export type LinkPageState = 'checking' | 'form' | 'done' | 'invalid';

/**
 * The step after a right password: the code (CODE), setting it up (SETUP) or — a temporary password of the main
 * administrator — a password of one's own first (PASSWORD, then CODE / SETUP).
 */
export interface ModuleLoginChallenge {
  twoFactor: 'CODE' | 'SETUP' | 'PASSWORD';
  ticket: string;
  expiresAt: string;
}
