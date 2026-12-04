import type {
  InvoiceStatus,
  PlanCode,
  SellerDetails,
  SubscriptionState,
} from '../interfaces/billing.interface';

/** The error codes of the API: the company has to pay — the page «Оплата» opens. */
export const PAYMENT_CODES = ['PLAN_REQUIRED', 'SUBSCRIPTION_EXPIRED'];
/** The error code of the API: the head has not signed the public offer yet — the page «Оферта» opens. */
export const TERMS_REQUIRED = 'TERMS_REQUIRED';
/** The page of the offer inside the module (the guard and the interceptor lead there). */
export const TERMS_PAGE = '/terms';

export const PLAN_LABELS: Record<PlanCode, string> = {
  MONTHLY: 'Місячний',
  YEARLY: 'Річний',
  ENTERPRISE: 'Enterprise',
};

export const STATE_LABELS: Record<SubscriptionState, string> = {
  NONE: 'Тариф не обрано',
  TRIAL: 'Пробний період',
  ACTIVE: 'Оплачено',
  EXPIRED: 'Доступ призупинено',
};

export const STATE_BADGES: Record<SubscriptionState, string> = {
  NONE: 'bg-warning/12 text-warning',
  TRIAL: 'bg-info/12 text-info',
  ACTIVE: 'bg-ok/12 text-ok',
  EXPIRED: 'bg-danger/12 text-danger',
};

export const INVOICE_LABELS: Record<InvoiceStatus, string> = {
  ISSUED: 'Очікує оплати',
  PAID: 'Оплачено',
  CANCELLED: 'Скасовано',
};

export const INVOICE_BADGES: Record<InvoiceStatus, string> = {
  ISSUED: 'bg-warning/12 text-warning',
  PAID: 'bg-ok/12 text-ok',
  CANCELLED: 'bg-sunken text-muted',
};

/** The line above the pages appears this many days before the access ends. */
export const NOTICE_DAYS = 7;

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

/** The fields of the requisites in the form of the main administrator. */
export const SELLER_FIELDS: {
  key: Exclude<keyof SellerDetails, 'vatPayer'>;
  label: string;
  hint?: string;
}[] = [
  { key: 'name', label: 'Продавець', hint: 'ТОВ «…» або ФОП …' },
  { key: 'code', label: 'ЄДРПОУ / РНОКПП' },
  { key: 'ipn', label: 'ІПН (платника ПДВ)' },
  { key: 'address', label: 'Адреса' },
  { key: 'iban', label: 'IBAN' },
  { key: 'bank', label: 'Банк' },
  { key: 'phone', label: 'Телефон' },
  { key: 'email', label: 'Email для листів про рахунки' },
  { key: 'taxNote', label: 'Податковий статус', hint: 'Платник єдиного податку 3 групи' },
  { key: 'signerName', label: 'Хто підписує рахунки' },
  { key: 'signerPosition', label: 'Посада' },
];

/** How a payment is found: shown on «Оплата» under the invoices. */
export const BANK_AUTO_TEXT =
  'Оплата зараховується сама: у робочі дні о 9:00 і 17:00 модуль перевіряє виписку банку. Оплата після 17:00 з’явиться наступного ранку.';
export const BANK_MANUAL_TEXT = 'Статус зміниться на «Оплачено», щойно продавець отримає гроші.';
