import type { PlanCode, SellerDetails } from '../shared/interfaces/billing.interface.js';

/** The only row of `billing_settings`. */
export const BILLING_SETTINGS_ID = 1;

export const PLAN_CODES: readonly PlanCode[] = ['MONTHLY', 'YEARLY', 'ENTERPRISE'];

export const PLAN_LABELS: Record<PlanCode, string> = {
  MONTHLY: 'Місячний',
  YEARLY: 'Річний',
  ENTERPRISE: 'Enterprise',
};

/** Months paid by one invoice of the plan (Enterprise — as agreed: the invoice of the administrator, the purpose). */
export const PLAN_MONTHS: Record<Exclude<PlanCode, 'ENTERPRISE'>, number> = { MONTHLY: 1, YEARLY: 12 };

export const PLAN_PERIODS: Record<PlanCode, string> = {
  MONTHLY: 'за місяць',
  YEARLY: 'за рік',
  ENTERPRISE: 'індивідуально',
};

export const PLAN_DESCRIPTIONS: Record<PlanCode, string> = {
  MONTHLY: 'Повний доступ для всієї компанії, оплата щомісяця. Перейти на річний можна будь-коли.',
  YEARLY: 'Повний доступ на 12 місяців однією оплатою — вигідніше за помісячну.',
  ENTERPRISE:
    'Довготривала співпраця на особливих умовах: строк і сума — як домовимось. Залиште заявку — адміністратор зв’яжеться й виставить рахунок.',
};

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_DUE_DAYS = 5;
export const DEFAULT_INVOICE_PREFIX = 'КП';
export const DEFAULT_SERVICE_NAME = 'Послуги з надання доступу до програмного забезпечення «Керування проєктами»';

/** VAT rate when the seller pays VAT, %. */
export const VAT_RATE = 20;

/** Upper bound of a price / an invoice amount, UAH. */
export const MAX_PRICE = 10_000_000;
/** A manual invoice of the administrator: 1–36 months. */
export const MAX_INVOICE_MONTHS = 36;

// ── the bank ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The hours (Kyiv) the statement is read on working days: 9 — the day before and the days off, 17 — today. */
export const BANK_HOURS: readonly number[] = [9, 17];
export const BANK_SCHEDULE_TEXT = 'пн–пт о 9:00 (вчорашні оплати та вихідні) і о 17:00 (сьогоднішні), Київ';
/** The morning reading never goes further back than this (a long pause of the module). */
export const BANK_MAX_BACK_DAYS = 10;
/** The timer of one instance checks the clock this often, ms. */
export const BANK_TICK_MS = 60_000;
/**
 * The prefixes of the invoices of the same seller elsewhere (the portal, the other modules): a payment naming one of
 * them is not for this module, even when its payer pays here too.
 */
export const OTHER_INVOICE_PREFIXES: readonly string[] = ['ОП', 'ВО', 'КД', 'КП'];
/** Two amounts are the same within a kopeck. */
export const AMOUNT_TOLERANCE = 0.01;
/** A statement file of the administrator — at most. */
export const STATEMENT_MAX_BYTES = 5 * 1024 * 1024;
/** The invoice for the next period comes (and is sent) this many days before the paid one ends. */
export const RENEW_DAYS = 7;

/** Error codes the frontend reacts to (it opens the page «Оплата»). */
export const PLAN_REQUIRED = 'PLAN_REQUIRED';
export const SUBSCRIPTION_EXPIRED = 'SUBSCRIPTION_EXPIRED';

/** How long the guard keeps the answer for a company in memory, ms. */
export const GATE_CACHE_MS = 60_000;

/**
 * What a closed company still may open: the session and the sign-out, the page «Оплата» (and its invoices),
 * the name of the company in the header, the public offer (it is signed before the plan is chosen).
 */
export const GATE_OPEN_PATHS: readonly string[] = ['/api/auth', '/api/billing', '/api/company', '/api/terms'];

/** The main administrator, otherwise read-only (a support access), sets the prices and marks the payments here. */
export const VENDOR_PATH = '/api/billing/vendor/';

export const EMPTY_SELLER: SellerDetails = {
  name: '',
  code: '',
  ipn: '',
  address: '',
  iban: '',
  bank: '',
  phone: '',
  email: '',
  taxNote: '',
  vatPayer: false,
  signerName: '',
  signerPosition: '',
};

/** Without these an invoice cannot be paid. */
export const REQUIRED_SELLER_FIELDS: readonly (keyof SellerDetails)[] = ['name', 'code', 'address', 'iban', 'bank'];

export const GATE_MESSAGES = {
  PLAN_REQUIRED: 'Оберіть тариф на сторінці «Оплата» — після цього модуль відкриється',
  EXPIRED: 'Оплачений строк закінчився — оплатіть рахунок на сторінці «Оплата»',
} as const;
