import type { CompanyRef } from './project.interface';

/** How a company pays: paid, the free period, not paid, or elsewhere (the portal, an agreement). */
export type CompanyPayment = 'PAID' | 'TRIAL' | 'UNPAID' | 'NOT_REQUIRED';
/** The public offer: signed in the edition in force, waits for the head, not required. */
export type CompanyOffer = 'SIGNED' | 'WAITING' | 'NOT_REQUIRED';
/** The filter of the accounts. */
export type AdminUserStatus = 'active' | 'blocked' | 'locked' | 'nomfa' | 'temporary';

/** GET api/admin/companies */
export interface AdminCompanyRow {
  id: string;
  name: string;
  edrpou: string;
  createdAt: string;
  source: 'portal' | 'self';
  industry: string | null;
  headName: string;
  headPosition: string;
  address: string;
  head: { fullName: string; email: string } | null;
  users: number;
  projects: number;
  openIssues: number;
  lastActivityAt: string | null;
  payment: CompanyPayment;
  paymentUntil: string | null;
  offer: CompanyOffer;
}

/** The requisites the main administrator changes. */
export interface AdminCompanyForm {
  name: string;
  headName: string;
  headPosition: string;
  address: string;
  industry: string;
}

/** GET api/admin/users */
export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  company: CompanyRef | null;
  isActive: boolean;
  lockedUntil: string | null;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  temporaryPasswordExpiresAt: string | null;
  lastSignInAt: string | null;
  createdAt: string;
  /** The account of ADMIN_EMAIL: nobody blocks it or changes its role. */
  protected: boolean;
  self: boolean;
}

export interface AdminUsersPage {
  rows: AdminUserRow[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminUsersQuery {
  search: string;
  status: AdminUserStatus | '';
  companyId: string;
  role: string;
  offset: number;
}

/** A new account (or a changed one): the role and, for a role of a company, the company. */
export interface AdminUserForm {
  email: string;
  fullName: string;
  role: string;
  legalEntityId: string;
}

/** A new account or a new temporary password — shown once. */
export interface IssuedPassword {
  user: AdminUserRow;
  temporaryPassword: string;
  expiresAt: string;
}

/** GET api/admin/activity */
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

/** A compact column header: the short text in the table, the full one on hover. */
export interface AdminColumn {
  short: string;
  full: string;
}

/** A badge of a state: its text and its tone (the classes of the badge). */
export interface StateBadge {
  text: string;
  tone: 'ok' | 'warning' | 'danger' | 'muted' | 'brand';
}
