import { describe, expect, it } from 'vitest';
import {
  dueSlot,
  fingerprintOf,
  foreignPrefix,
  matchPayment,
  monthsFromPurpose,
  numbersIn,
  windowOf,
} from './bank-match.utils.js';

const open = [
  { id: 'a', number: 'КП-2026-0007', total: 990, companyCode: '40000099' },
  { id: 'b', number: 'КП-2026-0008', total: 9900, companyCode: '40000077' },
];

describe('the payments of the bank', () => {
  it('finds the invoice number in a purpose, whatever the keyboard and the zeros', () => {
    expect([...numbersIn('Оплата за рахунком KП-2026-7 від 29.11.2026', 'КП').withPrefix]).toEqual(['2026-7']);
    expect([...numbersIn('рах. № 2026/00008', 'КП').bare]).toEqual(['2026-8']);
  });

  it('pays the invoice named, or the only open one of the payer of this amount', () => {
    expect(matchPayment({ amount: 990, purpose: 'Оплата КП-2026-0007', payerCode: '' }, open, 'КП')).toMatchObject({
      invoiceId: 'a',
      how: 'number',
    });
    expect(matchPayment({ amount: 1000, purpose: 'КП-2026-7', payerCode: '' }, open, 'КП').note).toBe(
      'переплата 10.00 грн',
    );
    expect(matchPayment({ amount: 500, purpose: 'КП-2026-7', payerCode: '' }, open, 'КП').invoiceId).toBeNull();
    expect(matchPayment({ amount: 9900, purpose: 'за послуги', payerCode: '40000077' }, open, 'КП')).toMatchObject({
      invoiceId: 'b',
      how: 'code-amount',
    });
    expect(matchPayment({ amount: 1, purpose: 'за послуги', payerCode: '40000077' }, open, 'КП').invoiceId).toBeNull();
  });

  it('a payment for the portal or another module is not ours', () => {
    expect(foreignPrefix('Оплата рахунку ОП-2026-00012', 'КП', ['ОП', 'КП', 'КД'])).toBe(true);
    expect(foreignPrefix('Оплата рахунку КП-2026-12', 'КП', ['ОП', 'КП', 'КД'])).toBe(false);
    expect(foreignPrefix('Оплата за доступ, рік', 'КП', ['ОП', 'КП', 'КД'])).toBe(false);
  });

  it('the term from the purpose: a year, months, a quarter, a range of dates', () => {
    expect(monthsFromPurpose('Оплата за доступ до ПЗ за рік, без ПДВ')).toBe(12);
    expect(monthsFromPurpose('річна підписка')).toBe(12);
    expect(monthsFromPurpose('за 6 міс.')).toBe(6);
    expect(monthsFromPurpose('на три місяці')).toBe(3);
    expect(monthsFromPurpose('за I квартал 2027')).toBe(3);
    expect(monthsFromPurpose('за період з 01.01.2027 по 31.12.2027')).toBe(12);
    expect(monthsFromPurpose('за листопад, місячна оплата')).toBe(1);
    expect(monthsFromPurpose('за 2 роки')).toBe(24);
    expect(monthsFromPurpose('оплата послуг')).toBeNull();
  });

  it('reads at 9:00 and 17:00 on working days only (Kyiv)', () => {
    // Tuesday 1 December 2026, 9:30 in Kyiv
    expect(dueSlot(new Date('2026-12-01T07:30:00Z'))).toEqual({ slot: '2026-12-01 09', hour: 9, day: '2026-12-01' });
    expect(dueSlot(new Date('2026-12-01T15:05:00Z'))?.slot).toBe('2026-12-01 17');
    expect(dueSlot(new Date('2026-12-01T06:59:00Z'))).toBeNull();
    // Saturday
    expect(dueSlot(new Date('2026-12-05T08:00:00Z'))).toBeNull();
  });

  it('17:00 — today; 9:00 — from the last reading to yesterday (Monday — Friday to Sunday)', () => {
    expect(windowOf(17, '2026-12-01', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(windowOf(9, '2026-12-02', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(windowOf(9, '2026-12-07', '2026-12-04')).toEqual({ from: '2026-12-04', to: '2026-12-06' });
    expect(windowOf(9, '2026-12-07', null)).toEqual({ from: '2026-12-06', to: '2026-12-06' });
    expect(windowOf(9, '2026-12-30', '2026-11-01')).toEqual({ from: '2026-12-20', to: '2026-12-29' });
  });

  it('the same payment read twice has one fingerprint', () => {
    const row = {
      bookedOn: '2026-12-01',
      amount: 990,
      payerName: 'ТОВ',
      payerCode: '40000099',
      payerIban: 'UA1',
      recipientIban: '',
      recipientCode: '',
      purpose: ' КП-2026-7 ',
      docNumber: '15',
    };
    expect(fingerprintOf(row)).toBe(fingerprintOf({ ...row, purpose: 'КП-2026-7', payerName: 'інша назва' }));
  });
});
