import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ADMIN_ROLE, COMPANY_REQUIRED, COMPANY_REQUIRED_MESSAGE } from '../../auth/auth.constants.js';
import type { ProjectsUser } from '../../shared/interfaces/auth.interface.js';

/** The main administrator signed in here (not a support access from the portal): no company of his own. */
export const isMainAdmin = (user: Pick<ProjectsUser, 'role' | 'support'>): boolean =>
  user.role === ADMIN_ROLE && !user.support;

/**
 * The legal entity of the user's data: null — every company (the main administrator who named none),
 * otherwise the company of the account (or the one the main administrator named for this request).
 */
export function entityScope(user: Pick<ProjectsUser, 'role' | 'support' | 'legalEntityId'>): string | null {
  if (isMainAdmin(user)) return user.legalEntityId ?? null;
  if (!user.legalEntityId) {
    throw new ForbiddenException(
      'Обліковий запис не прив’язано до юрособи — відкрийте модуль з порталу, обравши юрособу',
    );
  }
  return user.legalEntityId;
}

/** A page of one company: the main administrator must name it (the selector of the page), the others have theirs. */
export function requireEntity(user: Pick<ProjectsUser, 'role' | 'support' | 'legalEntityId'>): string {
  const scope = entityScope(user);
  if (!scope) throw new ConflictException({ code: COMPANY_REQUIRED, message: COMPANY_REQUIRED_MESSAGE });
  return scope;
}

/** The company the main administrator named for a request: a uuid in the header, anything else — none. */
export function companyOfHeader(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const id = raw.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null;
}
