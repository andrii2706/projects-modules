import { NOTICE_DAYS } from '../constants/billing.constants';
import type { BillingNotice, BillingView, InvoiceView } from '../interfaces/billing.interface';
import { plural, uaDate } from './projects.utils';

/** 1250.5 → «1 250,50 грн». */
export function formatUah(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return `${amount.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} грн`;
}

/** The last day of access: the paid one or the free one, whichever is later. */
export function accessUntil(view: Pick<BillingView, 'trialUntil' | 'paidUntil'>): string | null {
  const { trialUntil, paidUntil } = view;
  if (paidUntil && (!trialUntil || paidUntil > trialUntil)) return paidUntil;
  return trialUntil;
}

/** The unpaid invoice the company is asked to pay now (the oldest one waiting). */
export function openInvoice(invoices: readonly InvoiceView[]): InvoiceView | null {
  const open = invoices.filter((i) => i.status === 'ISSUED');
  return open.length ? open[open.length - 1]! : null;
}

/** What the invoice says about itself in one line: paid on, due by, overdue since. */
export function invoiceNote(i: InvoiceView): string {
  if (i.status === 'PAID') {
    const how = i.paidHow === 'bank' ? ' · з виписки банку' : '';
    return `${i.paidAt ? `оплачено ${uaDate(i.paidAt)}` : 'оплачено'}${how}`;
  }
  if (i.status === 'CANCELLED') return 'не потрібно оплачувати';
  return i.overdue ? `строк минув ${uaDate(i.dueDate)}` : `оплатити до ${uaDate(i.dueDate)}`;
}

/**
 * The line above the pages: nothing while all is well; the end of the free / paid period close, an invoice
 * waiting, a closed module. Only for a company that pays this module itself.
 */
export function billingNotice(view: BillingView | null): BillingNotice | null {
  if (!view?.required) return null;
  const action = view.canManage ? 'Перейти до оплати' : '';
  const ask = view.canManage ? '' : ' Зверніться до керівника компанії.';
  if (view.state === 'NONE') {
    return { tone: 'warning', text: `Оберіть тариф, щоб працювати в модулі.${ask}`, action };
  }
  if (view.state === 'EXPIRED') {
    return {
      tone: 'danger',
      text: `Оплачений строк закінчився — модуль призупинено.${ask}`,
      action,
    };
  }
  const until = accessUntil(view);
  const open = openInvoice(view.invoices);
  if (open?.overdue) {
    return { tone: 'danger', text: `Рахунок № ${open.number} не оплачено вчасно.${ask}`, action };
  }
  if (view.daysLeft !== null && view.daysLeft <= NOTICE_DAYS && until) {
    const left =
      view.daysLeft <= 1
        ? 'сьогодні останній день'
        : `ще ${plural(view.daysLeft, ['день', 'дні', 'днів'])}`;
    const what = view.state === 'TRIAL' ? 'Пробний період' : 'Оплачений строк';
    const paid = open ? ` Рахунок № ${open.number} очікує оплати.` : '';
    return { tone: 'warning', text: `${what} до ${uaDate(until)} — ${left}.${paid}${ask}`, action };
  }
  return null;
}
