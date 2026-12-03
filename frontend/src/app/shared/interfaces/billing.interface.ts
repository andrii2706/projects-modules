/** The plans of the own payment: a month or a year at a time; Enterprise — the terms agreed one by one. */
export type PlanCode = 'MONTHLY' | 'YEARLY' | 'ENTERPRISE';

/** NONE — no plan chosen yet; TRIAL — the free period; ACTIVE — paid; EXPIRED — closed until paid. */
export type SubscriptionState = 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED';

/** ISSUED — waits for the money; PAID — the money came; CANCELLED — not to be paid. */
export type InvoiceStatus = 'ISSUED' | 'PAID' | 'CANCELLED';

export interface SellerDetails {
  name: string;
  code: string;
  ipn: string;
  address: string;
  iban: string;
  bank: string;
  phone: string;
  email: string;
  taxNote: string;
  vatPayer: boolean;
  signerName: string;
  signerPosition: string;
}

export interface PlanOffer {
  plan: PlanCode;
  label: string;
  price: number | null;
  period: string;
  description: string;
}

export interface InvoiceView {
  id: string;
  number: string;
  plan: PlanCode;
  periodFrom: string;
  periodTo: string;
  issuedAt: string;
  dueDate: string;
  total: number;
  vatAmount: number;
  status: InvoiceStatus;
  paidAt: string | null;
  overdue: boolean;
  /** bank — the payment came in the statement of the bank; manual — marked by the administrator. */
  paidHow: 'bank' | 'manual' | null;
  /** Last sent by mail (ISO). */
  sentAt: string | null;
  legalEntityId: string | null;
  buyerName: string;
}

/** GET api/billing — the page «Оплата». */
export interface BillingView {
  /** The company pays this module itself; false — through the portal (nothing to pay here). */
  required: boolean;
  state: SubscriptionState;
  plan: PlanCode | null;
  trialUntil: string | null;
  paidUntil: string | null;
  daysLeft: number | null;
  /** The heads of the company: choose the plan, see and download the invoices. */
  canManage: boolean;
  plans: PlanOffer[];
  invoices: InvoiceView[];
  sellerReady: boolean;
  /** The payment closes the module (production); locally only shown. */
  enforced: boolean;
  /** Enterprise: the request is with the administrator (ISO). */
  enterpriseRequestedAt: string | null;
  /** The bank is read by itself twice a working day — a payment shows up without anybody. */
  bankAuto: boolean;
}

export interface BillingSettingsView {
  seller: SellerDetails;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  serviceName: string;
  invoicePrefix: string;
  dueDays: number;
  trialDays: number;
  ready: boolean;
}

export interface VendorCompanyRow {
  legalEntityId: string;
  name: string;
  edrpou: string;
  source: 'portal' | 'self';
  billingRequired: boolean;
  billingSince: string | null;
  plan: PlanCode | null;
  state: SubscriptionState;
  trialUntil: string | null;
  paidUntil: string | null;
  unpaidInvoices: number;
  overdueInvoices: number;
  enterpriseRequestedAt: string | null;
  enterpriseNote: string;
}

export type BankTxStatus = 'MATCHED' | 'UNMATCHED' | 'IGNORED';

/** One payment of the statement of the bank. */
export interface BankTxView {
  id: string;
  bookedOn: string;
  amount: number;
  payerName: string;
  payerCode: string;
  purpose: string;
  status: BankTxStatus;
  note: string;
  invoiceNumber: string | null;
  legalEntityId: string | null;
  companyName: string | null;
  source: 'api' | 'file';
}

/** One reading of the bank (scheduled, started by hand, a file). */
export interface BankRunView {
  slot: string;
  fromDay: string;
  toDay: string;
  source: 'api' | 'file';
  startedAt: string;
  finishedAt: string | null;
  read: number;
  added: number;
  matched: number;
  unmatched: number;
  renewed: number;
  error: string;
}

/** GET api/billing/vendor/bank. */
export interface BankStatusView {
  connected: boolean;
  provider: string;
  schedule: string;
  runs: BankRunView[];
  unmatched: BankTxView[];
}

/** How the administrator ties a payment: to an open invoice, or to a company for some months. */
export interface BankLinkForm {
  invoiceId?: string;
  legalEntityId?: string;
  months?: number;
}

/** A line above the pages: where the payment stands, when it needs attention. */
export interface BillingNotice {
  tone: 'warning' | 'danger' | 'info';
  text: string;
  /** The heads see a button to the page «Оплата». */
  action: string;
}

/** A manual invoice of the main administrator. */
export interface VendorInvoiceForm {
  months: number;
  total: number;
  description: string;
}
