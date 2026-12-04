import type { Request } from 'express';
import type { SupportGrant } from '../../platform/contracts/session.js';
import type { COMPANY_ROLES, ENTRANCE_REFUSALS } from '../../auth/auth.constants.js';

/** The signed-in user of a request, as the guard checked him. */
export interface ProjectsUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  legalEntityId: string | null;
  /** The support access of the main administrator (read-only, until a time) — null for everybody else. */
  support?: SupportGrant | null;
}

export interface ProjectsRequest extends Request {
  user?: ProjectsUser;
}

/** The claims of the session of this module (HS256, the cookie of this module). */
export interface ProjectsSessionClaims {
  sub: string;
  ent: string | null;
  role: string;
  /** The start of the session, seconds — the sliding session never outlives SESSION_MAX_HOURS. */
  sst: number;
  /**
   * How the person came in: from the portal (a tile, a link of it) — «Вийти» takes them back to the portal;
   * through the sign-in page of this module — «Вийти» ends the session of the portal too and shows this page.
   */
  via?: SessionEntry;
  /** A support access of the main administrator: read-only, ends at `until` at the latest. */
  sup?: SupportGrant;
  /** The temporary access of the vendor after a missed payment: the session ends at this time (seconds). */
  lim?: number;
  /** The version of the account it was issued for: a new password ends the older sessions. */
  ver?: number;
  iat?: number;
  exp?: number;
}

/** GET /api/auth/session */
export interface SessionView {
  user:
    | (ProjectsUser & {
        legalEntityName: string | null;
        via: SessionEntry;
        /** How the company works with projects — the words of the module (it | audit | legal | general). */
        industry: string;
        industryChosen: boolean;
        /** The company accepted the public offer in force (or it is not required) — false: only the offer page. */
        termsAccepted: boolean;
      })
    | null;
}

/** portal — came from the portal (SSO); login — by the own sign-in of this module (password + code). */
export type SessionEntry = 'portal' | 'login';

/** The answer of a sign-in step: the account (signed in) — as the sign-in page of the portal answers. */
export interface SignedInUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  legalEntityId: string | null;
  /** Always false here: this module never hands out temporary passwords. */
  mustChangePassword: boolean;
}

/**
 * The step after a right password: the code from the phone (CODE), setting it up (SETUP) or — a temporary password
 * of the main administrator — a password of one's own first (PASSWORD).
 */
export type LoginStep = 'CODE' | 'SETUP' | 'PASSWORD';

/** The password was right — the next step of the sign-in. */
export interface LoginChallenge {
  twoFactor: LoginStep;
  ticket: string;
  expiresAt: string;
}

export interface TwoFactorSetup {
  /** The key as text, in groups of four (for the manual entry). */
  secret: string;
  otpauthUrl: string;
  /** The QR code as a grid of cells (the page draws it; no image from a third party). */
  qr: { size: number; cells: string };
}

/** GET /api/auth/options — what the sign-in page offers. */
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

/** GET /api/auth/invitation?token= — whom the link invites, before the password is set. */
export interface InvitationInfo {
  email: string;
  company: string;
  role: string;
}

export type CompanyRole = (typeof COMPANY_ROLES)[number];
export type EntranceRefusal = (typeof ENTRANCE_REFUSALS)[number];

/** Who the session is for: the account, the legal entity of the session (a support access — the chosen one). */
export interface SessionSubject {
  id: string;
  role: string;
  legalEntityId: string | null;
  sessionVersion?: number;
}

/** The answer of the admission of a ticket: the account, or why not. */
export type Admission = { account: SessionSubject & { email: string } } | { refused: EntranceRefusal };

/** GET /api/access — the people of the company in this module. */
export interface AccessView {
  accounts: AccessAccount[];
  invitations: AccessInvitationView[];
  /** The support accesses of the main administrator to this company: who, when, why. */
  support: SupportVisit[];
}

export interface AccessAccount {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastSeenAt: string | null;
  /** The account of the one who asks — he does not change himself. */
  self: boolean;
}

export interface AccessInvitationView {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

export interface SupportVisit {
  at: string;
  reason: string;
}
