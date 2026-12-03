import type { ValueTransformer } from 'typeorm';
import type {
  BillingGate,
  SellerDetails,
  SubscriptionState,
  SubscriptionTerms,
} from '../../shared/interfaces/billing.interface.js';
import { REQUIRED_SELLER_FIELDS, VAT_RATE } from '../billing.constants.js';

/** numeric of Postgres comes as a string — the entity keeps a number. */
export const decimalColumn: ValueTransformer = {
  to: (v: number | null | undefined) => v,
  from: (v: string | null) => (v === null || v === undefined ? null : Number(v)),
};

const DAY_MS = 86_400_000;

/** Today in Kyiv, YYYY-MM-DD (the payment days are the days of the client). */
export function kyivToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(now);
}

const utc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day: string, days: number) => iso(utc(day) + days * DAY_MS);

/** The same day `months` later (31 January + 1 → 28/29 February). */
export function addMonths(day: string, months: number): string {
  const y = +day.slice(0, 4);
  const m = +day.slice(5, 7) - 1 + months;
  const d = +day.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m, Math.min(d, last)));
}

export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);

/** «29.11.2026». */
export const formatUa = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;

/** «1 234,50 грн». */
export const formatUah = (amount: number) =>
  `${amount.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} грн`;

/** Paid until a day — active; otherwise the free period; otherwise expired. */
export function subscriptionState(terms: SubscriptionTerms | null, today: string): SubscriptionState {
  if (!terms) return 'NONE';
  if (terms.paidUntil && terms.paidUntil >= today) return 'ACTIVE';
  if (terms.trialUntil >= today) return 'TRIAL';
  return 'EXPIRED';
}

/** What the guard lets through for a company that pays here. */
export function gateOf(state: SubscriptionState): BillingGate {
  if (state === 'NONE') return 'PLAN_REQUIRED';
  return state === 'EXPIRED' ? 'EXPIRED' : 'OK';
}

/** The last day of access: the paid one or the free one, whichever is later. */
export function coveredUntil(terms: SubscriptionTerms): string {
  return terms.paidUntil && terms.paidUntil > terms.trialUntil ? terms.paidUntil : terms.trialUntil;
}

/** Days of access left, today included; null — no plan. */
export function daysLeft(terms: SubscriptionTerms | null, today: string): number | null {
  if (!terms) return null;
  return Math.max(0, daysBetween(today, coveredUntil(terms)) + 1);
}

/** The period of the next invoice: from the day after the covered one (not earlier than today), `months` long. */
export function nextPeriod(terms: SubscriptionTerms, today: string, months: number) {
  const after = addDays(coveredUntil(terms), 1);
  const from = after > today ? after : today;
  return { from, to: addDays(addMonths(from, months), -1) };
}

/** A paid invoice extends the access to the end of its period (never shortens it). */
export function paidUntilAfter(paidUntil: string | null, periodTo: string): string {
  return paidUntil && paidUntil > periodTo ? paidUntil : periodTo;
}

/** The amount to pay split into «без ПДВ» and «ПДВ 20 %» (only when the seller pays VAT). */
export function vatSplit(total: number, vatPayer: boolean) {
  const cents = Math.round(total * 100);
  if (!vatPayer) return { net: cents / 100, vatAmount: 0, total: cents / 100 };
  const net = Math.round(cents / (1 + VAT_RATE / 100));
  return { net: net / 100, vatAmount: (cents - net) / 100, total: cents / 100 };
}

/** The requisites an invoice cannot do without, still empty. */
export function missingSellerFields(seller: SellerDetails): (keyof SellerDetails)[] {
  return REQUIRED_SELLER_FIELDS.filter((k) => !String(seller[k] ?? '').trim());
}

/** «КП-2026-0007». */
export const invoiceNumber = (prefix: string, year: number, sequence: number) =>
  `${prefix ? `${prefix}-` : ''}${year}-${String(sequence).padStart(4, '0')}`;

/** Not paid and its term is over. */
export const isOverdue = (status: string, dueDate: string, today: string) => status === 'ISSUED' && dueDate < today;

/** The free period of a company that starts paying here: `trialDays` from the day it started, that day included. */
export const trialEnd = (since: string, trialDays: number) => addDays(since, Math.max(0, trialDays - 1));

/** The path is one of `bases` or under it (/api/billing, /api/billing/renew — not /api/billingx). */
export const isUnder = (path: string, bases: readonly string[]) =>
  bases.some((b) => path === b || path.startsWith(`${b}/`));

/** The path the guard sees without the query. */
export const pathOf = (url: string) => url.split('?')[0] ?? url;
