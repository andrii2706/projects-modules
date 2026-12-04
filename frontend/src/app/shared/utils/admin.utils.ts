import {
  ACTION_LABELS,
  ADMIN_ROLE,
  ENTITY_LABELS,
  PROJECT_API,
  UNSCOPED_API,
} from '../constants/admin.constants';
import type { SupportGrant } from '../interfaces/access.interface';
import type { AdminUserRow, AdminUsersQuery, StateBadge } from '../interfaces/admin.interface';

/** The main administrator signed in here (not a support access from the portal): every company, none his own. */
export function isMainAdmin(
  user: { role: string; support?: SupportGrant | null } | null | undefined,
): boolean {
  return !!user && user.role === ADMIN_ROLE && !user.support;
}

/** The key of the project a request is about: «api/issues/ПВ-12/…» → «ПВ»; null — not about one project. */
export function projectKeyOf(url: string): string | null {
  const m = PROJECT_API.exec(url);
  if (!m?.[2]) return null;
  let ref = m[2];
  try {
    ref = decodeURIComponent(ref);
  } catch {
    return null;
  }
  const key = m[1] === 'issues' ? ref.replace(/-\d+$/, '') : ref;
  return key.trim().toUpperCase() || null;
}

/**
 * The company a request of the main administrator names: a request about a project — the company of that project
 * (when only one company has the key); otherwise the company chosen on the page; the session, his own pages and
 * «Оплати модуля» — none.
 */
export function companyForRequest(
  url: string,
  selected: string | null,
  companiesOfKey: (key: string) => readonly string[],
): string | null {
  if (UNSCOPED_API.test(url)) return null;
  const key = projectKeyOf(url);
  if (key) {
    const owners = companiesOfKey(key);
    if (owners.length === 1) return owners[0]!;
  }
  return selected;
}

/** The states of an account as badges: switched off, locked now, a temporary password, no code from the phone. */
export function userBadges(u: AdminUserRow, now = Date.now()): StateBadge[] {
  const out: StateBadge[] = [];
  if (!u.isActive) out.push({ text: 'заблокований', tone: 'danger' });
  else if (u.lockedUntil && Date.parse(u.lockedUntil) > now) {
    out.push({ text: 'вхід тимчасово заблоковано', tone: 'warning' });
  } else out.push({ text: 'активний', tone: 'ok' });
  if (u.mustChangePassword) {
    const expired =
      !!u.temporaryPasswordExpiresAt && Date.parse(u.temporaryPasswordExpiresAt) < now;
    out.push(
      expired
        ? { text: 'тимчасовий пароль прострочено', tone: 'warning' }
        : { text: 'тимчасовий пароль', tone: 'brand' },
    );
  }
  out.push(
    u.mfaEnabled
      ? { text: 'код з телефону', tone: 'muted' }
      : { text: 'без коду', tone: 'warning' },
  );
  return out;
}

/** «1–25 з 112»; nothing — «0 з 0». */
export function pageText(offset: number, shown: number, total: number): string {
  if (!total || !shown) return `0 з ${total}`;
  return `${offset + 1}–${offset + shown} з ${total}`;
}

/** The query of the list of the accounts (empty filters are not sent). */
export function usersParams(query: AdminUsersQuery, limit: number): Record<string, string> {
  const params: Record<string, string> = { limit: String(limit), offset: String(query.offset) };
  if (query.search.trim()) params['search'] = query.search.trim();
  if (query.status) params['status'] = query.status;
  if (query.companyId) params['companyId'] = query.companyId;
  if (query.role) params['role'] = query.role;
  return params;
}

/** An entry of the journal in words. */
export const actionText = (action: string) => ACTION_LABELS[action] ?? action;
export const entityText = (entity: string) => ENTITY_LABELS[entity] ?? entity;

/** «04.12.2026, 14:05» in Kyiv time; nothing — an empty string. */
export function kyivDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
