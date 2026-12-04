import { TEMPORARY_PASSWORD_ALPHABET, TEMPORARY_PASSWORD_LENGTH } from '../admin.constants.js';
import {
  accountActionProblem,
  clampLimit,
  companyProblem,
  likePattern,
  offerOf,
  paymentOf,
  temporaryPassword,
  userFilter,
} from './admin.utils.js';

describe('admin utils', () => {
  const today = '2026-12-04';

  it('the payment of a company follows the rules of the billing', () => {
    expect(paymentOf(false, { trialUntil: '2026-12-31', paidUntil: null }, today)).toEqual({
      payment: 'NOT_REQUIRED',
      until: null,
    });
    expect(paymentOf(true, { trialUntil: '2026-11-01', paidUntil: '2027-01-31' }, today)).toEqual({
      payment: 'PAID',
      until: '2027-01-31',
    });
    expect(paymentOf(true, { trialUntil: '2026-12-10', paidUntil: null }, today)).toEqual({
      payment: 'TRIAL',
      until: '2026-12-10',
    });
    expect(paymentOf(true, { trialUntil: '2026-11-10', paidUntil: '2026-11-30' }, today)).toEqual({
      payment: 'UNPAID',
      until: '2026-11-30',
    });
    expect(paymentOf(true, null, today)).toEqual({ payment: 'UNPAID', until: null });
  });

  it('the offer: not required, signed in this edition or waiting', () => {
    expect(offerOf(false, null, 'v2')).toBe('NOT_REQUIRED');
    expect(offerOf(true, 'v2', 'v2')).toBe('SIGNED');
    expect(offerOf(true, 'v1', 'v2')).toBe('WAITING');
    expect(offerOf(true, null, 'v2')).toBe('WAITING');
  });

  it('the search is a parameter, its own wildcards taken literally', () => {
    expect(likePattern('  Ol%Na_ ')).toBe('%ol\\%na\\_%');
    const f = userFilter({ search: "x' OR 1=1 --", companyId: 'c-1', role: 'HR', status: 'blocked' });
    expect(f.params).toEqual(["%x' or 1=1 --%", 'c-1', 'HR']);
    expect(f.where.join(' ')).not.toContain('OR 1=1');
    expect(f.where).toContain('NOT a.is_active');
    expect(f.where).toContain('a.legal_entity_id = $2');
    expect(f.where).toContain('a.role = $3');
  });

  it('each status has its condition; nothing chosen — no condition', () => {
    expect(userFilter({})).toEqual({ where: [], params: [] });
    expect(userFilter({ status: 'locked' }).where).toEqual(['a.locked_until > now()']);
    expect(userFilter({ status: 'nomfa' }).where).toEqual(['a.mfa_enabled_at IS NULL']);
    expect(userFilter({ status: 'temporary' }).where).toEqual(['a.must_change_password']);
    expect(userFilter({ status: 'active' }).where[0]).toMatch(/a\.is_active/);
  });

  it('the page size stays within bounds', () => {
    expect(clampLimit(undefined, 50, 200)).toBe(50);
    expect(clampLimit(0, 50, 200)).toBe(50);
    expect(clampLimit(500, 50, 200)).toBe(200);
    expect(clampLimit(20.7, 50, 200)).toBe(20);
  });

  it('a temporary password: unambiguous characters, letters and digits', () => {
    for (let i = 0; i < 20; i++) {
      const p = temporaryPassword();
      expect(p).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
      expect(p.split('').every((c) => TEMPORARY_PASSWORD_ALPHABET.includes(c))).toBe(true);
      expect(p).toMatch(/\d/);
      expect(p).toMatch(/[A-Za-z]/);
    }
    // a source of only letters at first: the next round brings a digit (letters and digits alternate)
    let round = 0;
    const source = (size: number) => Uint8Array.from({ length: size }, (_v, i) => (round === 0 ? 0 : i % 2 ? 54 : 1));
    const wrapped = (size: number) => {
      const bytes = source(size);
      round++;
      return bytes;
    };
    expect(temporaryPassword(wrapped)).toMatch(/\d/);
  });

  it('the main administrator never blocks himself; the account of ADMIN_EMAIL is protected', () => {
    const me = { id: 'me', email: 'chief@example.com', role: 'ADMIN' };
    expect(accountActionProblem('block', 'me', me, 'chief@example.com')?.status).toBe(409);
    expect(accountActionProblem('role', 'me', me, 'chief@example.com')?.message).toMatch(/власну роль/);
    expect(accountActionProblem('block', 'other', me, 'chief@example.com')?.status).toBe(403);
    expect(accountActionProblem('resetMfa', 'other', me, 'chief@example.com')?.status).toBe(403);
    expect(accountActionProblem('unblock', 'other', me, 'chief@example.com')).toBeNull();
    expect(accountActionProblem('unlock', 'me', me, 'chief@example.com')).toBeNull();
    const deputy = { id: 'd', email: 'deputy@example.com', role: 'ADMIN' };
    expect(accountActionProblem('block', 'me', deputy, 'chief@example.com')).toBeNull();
    const hr = { id: 'h', email: 'hr@example.com', role: 'HR' };
    expect(accountActionProblem('resetPassword', 'me', hr, 'chief@example.com')).toBeNull();
  });

  it('the company of an account follows its role', () => {
    expect(companyProblem('ADMIN', null)).toBeNull();
    expect(companyProblem('ADMIN', 'c')).toMatch(/усі компанії/);
    expect(companyProblem('HR', null)).toBe('Оберіть компанію');
    expect(companyProblem('DIRECTOR', 'c')).toBeNull();
  });
});
