import {
  ACCESS_MANAGER_ROLES,
  ENTRANCE_REFUSAL_TEXT,
  ROLE_LABELS,
} from '../constants/access.constants';
import type { SupportGrant } from '../interfaces/access.interface';

/** The heads of the company and the main administrator manage the access; a support access never does. */
export function canManageAccess(
  user: { role: string; support?: SupportGrant | null } | null | undefined,
): boolean {
  return (
    !!user && !user.support && (user.role === 'ADMIN' || ACCESS_MANAGER_ROLES.includes(user.role))
  );
}

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/** The text of a refused entrance; null — not a refusal (the session simply ended). */
export function refusalText(reason: string | null | undefined): string | null {
  return reason ? (ENTRANCE_REFUSAL_TEXT[reason] ?? ENTRANCE_REFUSAL_TEXT['sso']!) : null;
}

/** «до 14:35» — the end of a support access (seconds) in Kyiv time. */
export function untilText(until: number): string {
  return new Date(until * 1000).toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });
}

/** «12 листопада, 14:35» */
export function whenText(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });
}
