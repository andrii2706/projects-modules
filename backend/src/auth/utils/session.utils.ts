import type { ProjectsSessionClaims } from '../../shared/interfaces/auth.interface.js';
import { ADMIN_ROLE } from '../auth.constants.js';

/**
 * Does a session still hold: the account is on and of the same version; an ordinary session — the same legal entity as the account now
 * (a head moved the person to another company — the session ends); the main administrator — any company he chose;
 * a support access — the main administrator's own account and a company named in it.
 */
export function sessionHolds(
  claims: ProjectsSessionClaims | null,
  account: { isActive: boolean; role: string; legalEntityId: string | null; sessionVersion?: number } | null,
): boolean {
  if (!claims || !account?.isActive) return false;
  // a new password (or a reset of the code from the phone) ended the sessions issued before it
  if ((claims.ver ?? 0) !== (account.sessionVersion ?? 0)) return false;
  if (claims.sup) return account.role === ADMIN_ROLE && !!claims.ent;
  return account.role === ADMIN_ROLE || account.legalEntityId === claims.ent;
}
