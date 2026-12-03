import { createHash } from 'node:crypto';
import type { MatchResult, OpenInvoice, StatementRow } from '../../shared/interfaces/billing.interface.js';
import { AMOUNT_TOLERANCE, BANK_HOURS, BANK_MAX_BACK_DAYS } from '../billing.constants.js';
import { addDays, daysBetween } from './billing.utils.js';

/** Latin letters that look like Cyrillic ones (a prefix typed on another keyboard): КП, KП, KП … */
const LOOKALIKE: Record<string, string> = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  I: 'І',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
  Y: 'У',
  '0': 'О',
};

const keyOf = (year: string, seq: string) => `${year}-${Number(seq)}`;
const normalPrefix = (prefix: string) =>
  Array.from(prefix.toUpperCase())
    .map((c) => LOOKALIKE[c] ?? c)
    .join('');

/**
 * The invoice numbers in a purpose of payment: `withPrefix` — with the prefix of this module (КП-2026-12,
 * кп 2026/00012, KП2026-12), `bare` — only «2026-00012» (a date like «2026-11» looks so too — it alone never
 * decides).
 */
export function numbersIn(purpose: string, prefix: string): { withPrefix: Set<string>; bare: Set<string> } {
  const upper = purpose.toUpperCase();
  const own = normalPrefix(prefix);
  const withPrefix = new Set<string>();
  const bare = new Set<string>();
  const re = /([A-ZА-ЯІЇЄҐ0]{1,4})?\s*[-–—№#]?\s*(20\d{2})\s*[-–—/.\s]\s*(\d{1,6})(?!\d)/g;
  for (const m of upper.matchAll(re)) {
    const key = keyOf(m[2]!, m[3]!);
    const letters = Array.from(m[1] ?? '')
      .map((c) => LOOKALIKE[c] ?? c)
      .join('');
    if (own && letters && letters.endsWith(own)) withPrefix.add(key);
    else bare.add(key);
  }
  return { withPrefix, bare };
}

/** «КП-2026-0012» → «2026-12». */
export const numberKey = (number: string) => {
  const m = /(20\d{2})-(\d+)$/.exec(number);
  return m ? keyOf(m[1]!, m[2]!) : number;
};

/** Another module or the portal (another prefix of the same seller) — not a payment for this module. */
export function foreignPrefix(purpose: string, own: string, others: readonly string[]): boolean {
  // the letters only: a digit 0 stays a digit here (the year after the prefix)
  const upper = Array.from(purpose.toUpperCase())
    .map((c) => (c === '0' ? c : (LOOKALIKE[c] ?? c)))
    .join('');
  const mine = normalPrefix(own);
  return others
    .map(normalPrefix)
    .filter((p) => p && p !== mine)
    .some((p) => new RegExp(`(^|[^А-ЯІЇЄҐA-Z])${p}\\s*[-–—№#]?\\s*20\\d{2}`).test(upper));
}

const fmt = (n: number) => n.toFixed(2);

/**
 * Which open invoice a payment pays:
 *  1. the number with the prefix in the purpose and the amount — at least the total (more — paid, the overpayment
 *     is noted; less — a partial payment, left for the administrator);
 *  2. the number without the prefix — also the payer is the company of the invoice and the amount is exact;
 *  3. no number — the payer is the company of the only open invoice of exactly this amount.
 * Anything else — no invoice, with the reason.
 */
export function matchPayment(
  row: Pick<StatementRow, 'amount' | 'purpose' | 'payerCode'>,
  open: readonly OpenInvoice[],
  prefix: string,
  paidNumbers: ReadonlySet<string> = new Set(),
): MatchResult {
  const { withPrefix, bare } = numbersIn(row.purpose, prefix);
  const same = (a: number, b: number) => Math.abs(a - b) < AMOUNT_TOLERANCE;
  const byNumber = (keys: Set<string>) => open.filter((i) => keys.has(numberKey(i.number)));

  for (const inv of byNumber(withPrefix)) {
    if (row.amount + AMOUNT_TOLERANCE >= inv.total) {
      const over = row.amount - inv.total;
      return { invoiceId: inv.id, how: 'number', note: over >= AMOUNT_TOLERANCE ? `переплата ${fmt(over)} грн` : '' };
    }
    return {
      invoiceId: null,
      note: `часткова оплата рахунку ${inv.number}: ${fmt(row.amount)} з ${fmt(inv.total)} грн`,
    };
  }
  for (const inv of byNumber(bare)) {
    if (same(row.amount, inv.total) && !!row.payerCode && row.payerCode === inv.companyCode) {
      return { invoiceId: inv.id, how: 'number', note: '' };
    }
  }
  if (row.payerCode) {
    const candidates = open.filter((i) => i.companyCode === row.payerCode && same(i.total, row.amount));
    if (candidates.length === 1) {
      return { invoiceId: candidates[0]!.id, how: 'code-amount', note: 'без номера рахунку в призначенні' };
    }
    if (candidates.length > 1) return { invoiceId: null, note: 'кілька відкритих рахунків компанії на таку суму' };
  }
  const paid = [...withPrefix, ...bare].find((k) => paidNumbers.has(k));
  if (paid) return { invoiceId: null, note: 'рахунок за номером у призначенні вже оплачено' };
  return {
    invoiceId: null,
    note: withPrefix.size ? 'рахунку з таким номером немає серед відкритих' : 'номер рахунку не знайдено',
  };
}

const WORD_MONTHS: Record<string, number> = {
  один: 1,
  одна: 1,
  два: 2,
  дві: 2,
  три: 3,
  чотири: 4,
  шість: 6,
  дев: 9,
  дванадцять: 12,
};

/**
 * The term a payment without an invoice is for — from its purpose: «за рік», «річна», «за 6 міс», «на 3 місяці»,
 * «квартал», «півроку», «з 01.01.2027 по 31.12.2027». null — the purpose does not say (the plan decides then, or
 * the administrator).
 */
export function monthsFromPurpose(purpose: string): number | null {
  const t = purpose.toLowerCase().replace(/[’'ʼ`]/g, '');
  const range = /з\s+(\d{2})\.(\d{2})\.(\d{4})\s*(?:р\.?)?\s*(?:по|до|-|–)\s*(\d{2})\.(\d{2})\.(\d{4})/.exec(t);
  if (range) {
    const from = `${range[3]}-${range[2]}-${range[1]}`;
    const to = `${range[6]}-${range[5]}-${range[4]}`;
    const months = Math.round((daysBetween(from, to) + 1) / 30.44);
    if (months >= 1 && months <= 36) return months;
  }
  const num = /(\d{1,2})\s*(?:-?\s*(?:ти|и|х))?\s*(?:міс|мес|month)/.exec(t);
  if (num) {
    const n = Number(num[1]);
    if (n >= 1 && n <= 36) return n;
  }
  const word = /(один|одна|два|дві|три|чотири|шість|дев|дванадцять)\S*\s+(?:календарн\S*\s+)?(?:міс|мес)/.exec(t);
  if (word) return WORD_MONTHS[word[1]!] ?? null;
  if (/пів\s*року|півріч/.test(t)) return 6;
  if (/квартал/.test(t)) return 3;
  if (/(\d)\s*рок|(два|дві)\s+рок/.test(t)) {
    const years = /(\d)\s*рок/.exec(t);
    const n = years ? Number(years[1]) : 2;
    if (n >= 1 && n <= 3) return n * 12;
  }
  if (/(?<![а-яіїєґ])(рік|року)(?![а-яіїєґ])|річн|year|annual|12\s*міс/.test(t)) return 12;
  if (/місяць|місяця|місячн|щоміс|month/.test(t)) return 1;
  return null;
}

/** The same payment read twice (the morning reading of a day already read, a file and the API) — one fingerprint. */
export function fingerprintOf(row: StatementRow): string {
  return createHash('sha256')
    .update(
      [row.bookedOn, row.amount.toFixed(2), row.payerCode, row.payerIban, row.docNumber, row.purpose.trim()].join('|'),
    )
    .digest('hex');
}

/** The clock of Kyiv: the day, the weekday (1 — Monday … 7 — Sunday), the hour. */
export function kyivClock(now: Date): { day: string; weekday: number; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts['weekday']!) + 1;
  return { day: `${parts['year']}-${parts['month']}-${parts['day']}`, weekday, hour: Number(parts['hour']) };
}

/**
 * The scheduled reading due now: on a working day from 9:00 — «YYYY-MM-DD 09», from 17:00 — «YYYY-MM-DD 17»
 * (the later one wins: a module started at 18:00 reads today). Saturday and Sunday — none.
 */
export function dueSlot(now: Date): { slot: string; hour: number; day: string } | null {
  const { day, weekday, hour } = kyivClock(now);
  if (weekday > 5) return null;
  const at = [...BANK_HOURS].reverse().find((h) => hour >= h);
  if (at === undefined) return null;
  return { slot: `${day} ${String(at).padStart(2, '0')}`, hour: at, day };
}

/**
 * The days a reading asks the bank for. 17:00 — today. 9:00 — from the day the last reading ended (its evening
 * payments) to yesterday: on Monday — Friday, Saturday and Sunday; never more than BANK_MAX_BACK_DAYS back.
 */
export function windowOf(hour: number, today: string, lastToDay: string | null): { from: string; to: string } {
  if (hour >= 17) return { from: today, to: today };
  const yesterday = addDays(today, -1);
  const earliest = addDays(today, -BANK_MAX_BACK_DAYS);
  let from = lastToDay && lastToDay < today ? lastToDay : yesterday;
  if (from < earliest) from = earliest;
  return { from: from > yesterday ? yesterday : from, to: yesterday };
}
