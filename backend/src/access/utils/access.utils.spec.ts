import { canManageAccess, invitationExpiry, isCompanyRole, normalizeEmail } from './access.utils.js';

describe('access to the module', () => {
  it('the heads of the company and the main administrator manage it; HR and a support access do not', () => {
    expect(canManageAccess({ role: 'ENTITY_ADMIN' })).toBe(true);
    expect(canManageAccess({ role: 'DIRECTOR' })).toBe(true);
    expect(canManageAccess({ role: 'HR' })).toBe(false);
    expect(canManageAccess({ role: 'ADMIN' })).toBe(true);
    expect(canManageAccess({ role: 'ADMIN', support: { reason: 'Звернення №42', until: 1 } })).toBe(false);
    expect(canManageAccess({ role: 'DIRECTOR', support: { reason: 'Звернення №42', until: 1 } })).toBe(false);
  });

  it('a company role only (ADMIN — never by an invitation of the company)', () => {
    expect(isCompanyRole('HR')).toBe(true);
    expect(isCompanyRole('ADMIN')).toBe(false);
    expect(isCompanyRole(undefined)).toBe(false);
  });

  it('emails without case and spaces; an invitation waits 14 days', () => {
    expect(normalizeEmail('  Olena.HR@Example.com ')).toBe('olena.hr@example.com');
    expect(invitationExpiry(new Date('2026-11-26T10:00:00Z')).toISOString()).toBe('2026-12-10T10:00:00.000Z');
  });
});
