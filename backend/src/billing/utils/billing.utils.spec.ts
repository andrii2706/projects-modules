import { describe, expect, it } from 'vitest';
import {
  addMonths,
  daysLeft,
  gateOf,
  isOverdue,
  isUnder,
  kyivToday,
  nextPeriod,
  paidUntilAfter,
  subscriptionState,
  trialEnd,
  vatSplit,
} from './billing.utils.js';

describe('the own payment', () => {
  it('the state: paid, the free period, over; no plan — choose one first', () => {
    expect(subscriptionState(null, '2026-11-29')).toBe('NONE');
    expect(subscriptionState({ trialUntil: '2026-12-01', paidUntil: null }, '2026-11-29')).toBe('TRIAL');
    expect(subscriptionState({ trialUntil: '2026-11-01', paidUntil: '2026-11-29' }, '2026-11-29')).toBe('ACTIVE');
    expect(subscriptionState({ trialUntil: '2026-11-01', paidUntil: '2026-11-28' }, '2026-11-29')).toBe('EXPIRED');
    expect(gateOf('NONE')).toBe('PLAN_REQUIRED');
    expect(gateOf('EXPIRED')).toBe('EXPIRED');
    expect(gateOf('TRIAL')).toBe('OK');
  });

  it('the next period follows the covered one, never earlier than today', () => {
    expect(nextPeriod({ trialUntil: '2026-12-12', paidUntil: null }, '2026-11-29', 1)).toEqual({
      from: '2026-12-13',
      to: '2027-01-12',
    });
    expect(nextPeriod({ trialUntil: '2026-10-01', paidUntil: null }, '2026-11-29', 12)).toEqual({
      from: '2026-11-29',
      to: '2027-11-28',
    });
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('a payment never shortens the access; the days left count today', () => {
    expect(paidUntilAfter('2027-06-01', '2027-01-01')).toBe('2027-06-01');
    expect(paidUntilAfter(null, '2027-01-01')).toBe('2027-01-01');
    expect(daysLeft({ trialUntil: '2026-11-29', paidUntil: null }, '2026-11-29')).toBe(1);
    expect(trialEnd('2026-11-29', 14)).toBe('2026-12-12');
    expect(trialEnd('2026-11-29', 0)).toBe('2026-11-29');
  });

  it('VAT only for a payer of VAT; an unpaid invoice past its term is overdue', () => {
    expect(vatSplit(990, false)).toEqual({ net: 990, vatAmount: 0, total: 990 });
    expect(vatSplit(1200, true)).toEqual({ net: 1000, vatAmount: 200, total: 1200 });
    expect(isOverdue('ISSUED', '2026-11-28', '2026-11-29')).toBe(true);
    expect(isOverdue('PAID', '2026-11-28', '2026-11-29')).toBe(false);
  });

  it('the guard: the open paths and their children only; the day of Kyiv', () => {
    expect(isUnder('/api/billing', ['/api/billing'])).toBe(true);
    expect(isUnder('/api/billing/renew', ['/api/billing'])).toBe(true);
    expect(isUnder('/api/billingx', ['/api/billing'])).toBe(false);
    expect(kyivToday(new Date('2026-11-29T22:30:00Z'))).toBe('2026-11-30');
  });
});
