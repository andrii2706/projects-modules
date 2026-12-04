import { randomBytes } from 'node:crypto';
import { ADMIN_ROLE } from '../../auth/auth.constants.js';
import { passwordProblems } from '../../auth/utils/password.utils.js';
import { coveredUntil, subscriptionState } from '../../billing/utils/billing.utils.js';
import type { SubscriptionTerms } from '../../shared/interfaces/billing.interface.js';
import type {
  AdminRefusal,
  AdminUserStatus,
  CompanyOffer,
  CompanyPayment,
  SqlFilter,
} from '../../shared/interfaces/admin.interface.js';
import { TEMPORARY_PASSWORD_ALPHABET, TEMPORARY_PASSWORD_LENGTH } from '../admin.constants.js';

/**
 * How the company pays, by the same rules as the guard and the page «Оплата»: a company that pays elsewhere — not
 * required; paid until a day; the free period; otherwise not paid (with the day its access ended, if any).
 */
export function paymentOf(
  billingRequired: boolean,
  terms: SubscriptionTerms | null,
  today: string,
): { payment: CompanyPayment; until: string | null } {
  if (!billingRequired) return { payment: 'NOT_REQUIRED', until: null };
  const state = subscriptionState(terms, today);
  if (state === 'ACTIVE') return { payment: 'PAID', until: terms!.paidUntil };
  if (state === 'TRIAL') return { payment: 'TRIAL', until: terms!.trialUntil };
  return { payment: 'UNPAID', until: terms ? coveredUntil(terms) : null };
}

/** The public offer of the company: required (as the offer gate decides) — signed in this edition or waiting. */
export function offerOf(required: boolean, signedVersion: string | null, currentVersion: string): CompanyOffer {
  if (!required) return 'NOT_REQUIRED';
  return signedVersion === currentVersion ? 'SIGNED' : 'WAITING';
}

/** A search text as a LIKE pattern: lower case, its own % and _ taken literally (ESCAPE '\'). */
export function likePattern(search: string): string {
  return `%${search
    .trim()
    .toLowerCase()
    .replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** A page size within the bounds; anything else — the default. */
export function clampLimit(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.floor(value), max);
}

/**
 * The conditions of the list of the accounts (alias `a` — accounts, `le` — its company). The values go only as
 * parameters ($n), never into the text of the query.
 */
export function userFilter(query: {
  search?: string;
  companyId?: string;
  role?: string;
  status?: AdminUserStatus;
}): SqlFilter {
  const where: string[] = [];
  const params: unknown[] = [];
  const next = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const search = query.search?.trim();
  if (search) {
    const p = next(likePattern(search));
    where.push(
      `(lower(a.email) LIKE ${p} ESCAPE '\\' OR lower(a.full_name) LIKE ${p} ESCAPE '\\' OR lower(coalesce(le.name, '')) LIKE ${p} ESCAPE '\\')`,
    );
  }
  if (query.companyId) where.push(`a.legal_entity_id = ${next(query.companyId)}`);
  if (query.role) where.push(`a.role = ${next(query.role)}`);
  switch (query.status) {
    case 'active':
      where.push('a.is_active AND (a.locked_until IS NULL OR a.locked_until <= now())');
      break;
    case 'blocked':
      where.push('NOT a.is_active');
      break;
    case 'locked':
      where.push('a.locked_until > now()');
      break;
    case 'nomfa':
      where.push('a.mfa_enabled_at IS NULL');
      break;
    case 'temporary':
      where.push('a.must_change_password');
      break;
  }
  return { where, params };
}

/** A temporary password: unambiguous letters and digits, always with both (the policy of the passwords holds). */
export function temporaryPassword(random: (size: number) => Uint8Array = randomBytes): string {
  const alphabet = TEMPORARY_PASSWORD_ALPHABET;
  for (;;) {
    // bytes beyond the last whole round of the alphabet are skipped: every character is equally likely
    const limit = 256 - (256 % alphabet.length);
    let out = '';
    while (out.length < TEMPORARY_PASSWORD_LENGTH) {
      for (const byte of random(TEMPORARY_PASSWORD_LENGTH * 2)) {
        if (byte < limit && out.length < TEMPORARY_PASSWORD_LENGTH) out += alphabet[byte % alphabet.length];
      }
    }
    if (/[A-Za-z]/.test(out) && /\d/.test(out) && !passwordProblems(out).length) return out;
  }
}

export type AccountAction = 'block' | 'unblock' | 'unlock' | 'resetMfa' | 'resetPassword' | 'role' | 'company';

/**
 * What the main administrator may not do with an account: himself — block, reset his code or password, change his
 * role (that is done on his own pages, by another administrator); the account of ADMIN_EMAIL — anything but
 * unblocking / unlocking (the next start would make it again anyway). null — allowed.
 */
export function accountActionProblem(
  action: AccountAction,
  actorId: string,
  target: { id: string; email: string; role: string },
  adminEmail: string,
): AdminRefusal | null {
  if (action === 'unblock' || action === 'unlock') return null;
  if (target.id === actorId) {
    const own: Record<string, string> = {
      block: 'Не можна заблокувати власний обліковий запис',
      resetMfa: 'Власний код з телефону скидає інший адміністратор',
      resetPassword: 'Власний пароль змінюйте в профілі',
      role: 'Не можна змінити власну роль',
      company: 'Головний адміністратор не прив’язаний до компанії',
    };
    return { status: 409, message: own[action]! };
  }
  if (target.role === ADMIN_ROLE && !!adminEmail && target.email.trim().toLowerCase() === adminEmail) {
    return { status: 403, message: 'Обліковий запис головного адміністратора з ADMIN_EMAIL захищено' };
  }
  return null;
}

/** The company of an account by its role: the main administrator has none, a role of a company needs one. */
export function companyProblem(role: string, legalEntityId: string | null | undefined): string | null {
  if (role === ADMIN_ROLE)
    return legalEntityId ? 'Головний адміністратор бачить усі компанії — не обирайте компанію' : null;
  return legalEntityId ? null : 'Оберіть компанію';
}
