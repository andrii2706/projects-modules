import type { ADMIN_ACCOUNT_ROLES, ADMIN_USER_STATUSES } from '../../admin/admin.constants.js';
import type { CompanyRef } from './project.interface.js';

/** How a company pays this module: paid, the free period, not paid, or it pays elsewhere (the portal, an agreement). */
export type CompanyPayment = 'PAID' | 'TRIAL' | 'UNPAID' | 'NOT_REQUIRED';
/** The public offer of the company: its head signed the edition in force, it waits for him, or it is not required. */
export type CompanyOffer = 'SIGNED' | 'WAITING' | 'NOT_REQUIRED';

export type AdminAccountRole = (typeof ADMIN_ACCOUNT_ROLES)[number];
/** The filter of the accounts: active (and not locked), switched off, locked now, no code, a temporary password. */
export type AdminUserStatus = (typeof ADMIN_USER_STATUSES)[number];

/** GET api/admin/companies — one company of the module. */
export interface AdminCompanyRow {
  id: string;
  name: string;
  edrpou: string;
  createdAt: string;
  source: 'portal' | 'self';
  /** How it works with projects (it | audit | legal | general); null — not chosen. */
  industry: string | null;
  /** The head as the statement of the offer names him, and the account that runs the company. */
  headName: string;
  headPosition: string;
  address: string;
  head: { fullName: string; email: string } | null;
  users: number;
  projects: number;
  openIssues: number;
  /** The latest entry of its journal (ISO); null — nothing yet. */
  lastActivityAt: string | null;
  payment: CompanyPayment;
  /** The last day of the paid or free period (YYYY-MM-DD); null — none. */
  paymentUntil: string | null;
  offer: CompanyOffer;
}

/** GET api/admin/users — one account of the module (the main administrators too). */
export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  company: CompanyRef | null;
  isActive: boolean;
  /** The sign-in is locked after wrong passwords / codes until (ISO); null — not locked now. */
  lockedUntil: string | null;
  mfaEnabled: boolean;
  /** A temporary password waits to be changed at the first sign-in, until (ISO; null — no term). */
  mustChangePassword: boolean;
  temporaryPasswordExpiresAt: string | null;
  lastSignInAt: string | null;
  createdAt: string;
  /** The account of ADMIN_EMAIL: nobody blocks it or changes its role. */
  protected: boolean;
  /** The account of the one who asks. */
  self: boolean;
}

export interface AdminUsersPage {
  rows: AdminUserRow[];
  total: number;
  limit: number;
  offset: number;
}

/** A new account or a new temporary password: shown to the main administrator once, never stored as text. */
export interface IssuedPassword {
  user: AdminUserRow;
  temporaryPassword: string;
  expiresAt: string;
}

/** GET api/admin/activity — one entry of the journal of the module (names of fields only, never values). */
export interface AdminActivityRow {
  id: string;
  at: string;
  company: CompanyRef | null;
  actor: { id: string; fullName: string; email: string } | null;
  action: string;
  entity: string;
  entityId: string | null;
  fields: string[];
}

/** What a rule of the account actions refuses: the status of the answer and its text. */
export interface AdminRefusal {
  status: 403 | 409;
  message: string;
}

/** The users filter as the SQL gets it: the conditions and their parameters (never the values in the text). */
export interface SqlFilter {
  where: string[];
  params: unknown[];
}
