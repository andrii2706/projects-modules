import { ACCESS_MANAGER_ROLES, COMPANY_ROLES, INVITATION_DAYS } from '../../auth/auth.constants.js';
import type { CompanyRole, ProjectsUser } from '../../shared/interfaces/auth.interface.js';

/** Emails are compared without case and spaces. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The heads of the company manage the access to this module; a support access never does (read-only). */
export function canManageAccess(user: Pick<ProjectsUser, 'role' | 'support'>): boolean {
  return !user.support && ACCESS_MANAGER_ROLES.includes(user.role);
}

export const isCompanyRole = (role: unknown): role is CompanyRole =>
  typeof role === 'string' && (COMPANY_ROLES as readonly string[]).includes(role);

/** Until when an invitation made now waits. */
export function invitationExpiry(now = new Date()): Date {
  return new Date(now.getTime() + INVITATION_DAYS * 86_400_000);
}
