import type { AdminUserRow } from '../interfaces/admin.interface';
import {
  actionText,
  companyForRequest,
  isMainAdmin,
  kyivDateTime,
  pageText,
  projectKeyOf,
  userBadges,
  usersParams,
} from './admin.utils';

const row = (over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'u1',
  email: 'olena@example.com',
  fullName: 'Олена Умовна',
  role: 'HR',
  company: { id: 'c1', name: 'ТОВ «Альфа»' },
  isActive: true,
  lockedUntil: null,
  mfaEnabled: true,
  mustChangePassword: false,
  temporaryPasswordExpiresAt: null,
  lastSignInAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  protected: false,
  self: false,
  ...over,
});

describe('admin utils', () => {
  it('the main administrator: signed in here, not a support access', () => {
    expect(isMainAdmin({ role: 'ADMIN' })).toBe(true);
    expect(isMainAdmin({ role: 'ADMIN', support: { reason: 'x', until: 1 } })).toBe(false);
    expect(isMainAdmin({ role: 'DIRECTOR' })).toBe(false);
    expect(isMainAdmin(null)).toBe(false);
  });

  it('the key of the project of a request', () => {
    expect(projectKeyOf('api/projects/%D0%9F%D0%92/board')).toBe('ПВ');
    expect(projectKeyOf('api/issues/%D0%9F%D0%92-12/comments')).toBe('ПВ');
    expect(projectKeyOf('api/projects')).toBeNull();
    expect(projectKeyOf('api/dashboard')).toBeNull();
  });

  it('a request names the company of its project, else the chosen one; his own pages — none', () => {
    const owners = (key: string) => (key === 'ПВ' ? ['c1'] : key === 'ДО' ? ['c1', 'c2'] : []);
    expect(companyForRequest('api/projects/%D0%9F%D0%92', 'c9', owners)).toBe('c1');
    expect(companyForRequest('api/projects/%D0%94%D0%9E', 'c2', owners)).toBe('c2');
    expect(companyForRequest('api/projects/%D0%94%D0%9E', null, owners)).toBeNull();
    expect(companyForRequest('api/dashboard', 'c3', owners)).toBe('c3');
    expect(companyForRequest('api/admin/users', 'c3', owners)).toBeNull();
    expect(companyForRequest('api/auth/session', 'c3', owners)).toBeNull();
    expect(companyForRequest('api/billing/vendor/companies', 'c3', owners)).toBeNull();
  });

  it('the badges of an account', () => {
    const now = Date.parse('2026-12-04T12:00:00Z');
    expect(userBadges(row(), now).map((b) => b.text)).toEqual(['активний', 'код з телефону']);
    expect(userBadges(row({ isActive: false, mfaEnabled: false }), now).map((b) => b.text)).toEqual(
      ['заблокований', 'без коду'],
    );
    expect(
      userBadges(row({ lockedUntil: '2026-12-04T12:10:00Z' }), now).map((b) => b.text)[0],
    ).toBe('вхід тимчасово заблоковано');
    expect(
      userBadges(
        row({ mustChangePassword: true, temporaryPasswordExpiresAt: '2026-12-01T00:00:00Z' }),
        now,
      ).map((b) => b.text),
    ).toContain('тимчасовий пароль прострочено');
  });

  it('the page and the query of the accounts', () => {
    expect(pageText(0, 25, 112)).toBe('1–25 з 112');
    expect(pageText(100, 12, 112)).toBe('101–112 з 112');
    expect(pageText(0, 0, 0)).toBe('0 з 0');
    expect(
      usersParams({ search: ' оле ', status: 'blocked', companyId: '', role: '', offset: 25 }, 25),
    ).toEqual({ limit: '25', offset: '25', search: 'оле', status: 'blocked' });
  });

  it('the journal in words, the time in Kyiv', () => {
    expect(actionText('ADMIN_USER_BLOCK')).toBe('Заблоковано обліковий запис');
    expect(actionText('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(kyivDateTime('2026-12-04T12:05:00Z')).toContain('14:05');
    expect(kyivDateTime(null)).toBe('');
  });
});
