import { describe, expect, it } from 'vitest';
import type { BillingView, InvoiceView } from '../interfaces/billing.interface';
import { accessUntil, billingNotice, formatUah, invoiceNote, openInvoice } from './billing.utils';

const invoice = (over: Partial<InvoiceView> = {}): InvoiceView => ({
  id: 'i1',
  number: 'КП-2026-0001',
  plan: 'MONTHLY',
  periodFrom: '2026-12-13',
  periodTo: '2027-01-12',
  issuedAt: '2026-11-29',
  dueDate: '2026-12-04',
  total: 990,
  vatAmount: 0,
  status: 'ISSUED',
  paidAt: null,
  overdue: false,
  paidHow: null,
  sentAt: null,
  legalEntityId: 'e1',
  buyerName: 'ТОВ «Вигадана»',
  ...over,
});

const view = (over: Partial<BillingView> = {}): BillingView => ({
  required: true,
  state: 'TRIAL',
  plan: 'MONTHLY',
  trialUntil: '2026-12-12',
  paidUntil: null,
  daysLeft: 14,
  canManage: true,
  plans: [],
  invoices: [],
  sellerReady: true,
  enforced: true,
  enterpriseRequestedAt: null,
  bankAuto: true,
  ...over,
});

describe('«Оплата»', () => {
  it('the amount in hryvnias; the last day of access', () => {
    expect(formatUah(1250.5).replace(/\s/g, ' ')).toBe('1 250,50 грн');
    expect(formatUah(null)).toBe('—');
    expect(accessUntil({ trialUntil: '2026-12-12', paidUntil: '2027-01-12' })).toBe('2027-01-12');
    expect(accessUntil({ trialUntil: '2026-12-12', paidUntil: null })).toBe('2026-12-12');
  });

  it('an invoice says whether it is paid, due or overdue', () => {
    expect(invoiceNote(invoice())).toBe('оплатити до 04.12.2026');
    expect(invoiceNote(invoice({ overdue: true }))).toBe('строк минув 04.12.2026');
    expect(invoiceNote(invoice({ status: 'PAID', paidAt: '2026-12-01' }))).toBe(
      'оплачено 01.12.2026',
    );
    expect(
      openInvoice([
        invoice({ id: 'new' }),
        invoice({ id: 'old' }),
        invoice({ id: 'p', status: 'PAID' }),
      ])?.id,
    ).toBe('old');
  });

  it('the line above the pages: only when the payment needs attention', () => {
    expect(billingNotice(view())).toBeNull();
    expect(billingNotice(view({ required: false, state: 'EXPIRED' }))).toBeNull();
    expect(billingNotice(view({ state: 'NONE', plan: null }))?.tone).toBe('warning');
    const closed = billingNotice(view({ state: 'EXPIRED', canManage: false }));
    expect(closed).toMatchObject({ tone: 'danger', action: '' });
    expect(closed?.text).toContain('Зверніться до керівника');
    const soon = billingNotice(view({ daysLeft: 3, invoices: [invoice()] }));
    expect(soon?.text).toBe(
      'Пробний період до 12.12.2026 — ще 3 дні. Рахунок № КП-2026-0001 очікує оплати.',
    );
    expect(billingNotice(view({ invoices: [invoice({ overdue: true })] }))?.tone).toBe('danger');
  });
});
