import { ADMIN_ROLE, COMPANY_ROLES } from '../auth/auth.constants.js';

/** The roles the main administrator gives: another main administrator (no company) or a role in a company. */
export const ADMIN_ACCOUNT_ROLES = [ADMIN_ROLE, ...COMPANY_ROLES] as const;

export const ADMIN_USER_STATUSES = ['active', 'blocked', 'locked', 'nomfa', 'temporary'] as const;

/** The pages of the accounts. */
export const ADMIN_USERS_DEFAULT_LIMIT = 50;
export const ADMIN_USERS_MAX_LIMIT = 200;
/** The journal of the module: the latest entries. */
export const ADMIN_ACTIVITY_DEFAULT_LIMIT = 50;
export const ADMIN_ACTIVITY_MAX_LIMIT = 200;
/** The search of the accounts is cut to this length. */
export const ADMIN_SEARCH_MAX = 100;

/** The heads of a company in the order its «head» is chosen: the one who registered it, then its administrator. */
export const HEAD_ROLES: readonly string[] = ['DIRECTOR', 'ENTITY_ADMIN'];

/** A temporary password: letters and digits that cannot be misread when dictated (no 0/O, 1/l/I). */
export const TEMPORARY_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export const TEMPORARY_PASSWORD_LENGTH = 14;

/** The journal: what the main administrator did with an account or a company. */
export const ADMIN_ACTIONS = {
  create: 'ADMIN_USER_CREATE',
  update: 'ADMIN_USER_UPDATE',
  block: 'ADMIN_USER_BLOCK',
  unblock: 'ADMIN_USER_UNBLOCK',
  unlock: 'ADMIN_USER_UNLOCK',
  resetMfa: 'ADMIN_USER_RESET_2FA',
  resetPassword: 'ADMIN_USER_RESET_PASSWORD',
  company: 'ADMIN_COMPANY_UPDATE',
} as const;

export const ADMIN_ONLY_MESSAGE = 'Лише для головного адміністратора';
export const USER_NOT_FOUND = 'Обліковий запис не знайдено';
export const COMPANY_NOT_FOUND = 'Компанію не знайдено';
