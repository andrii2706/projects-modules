/** The plans of the own payment: a month or a year at a time; Enterprise — the terms agreed one by one. */
export type PlanCode = 'MONTHLY' | 'YEARLY' | 'ENTERPRISE';

/** NONE — no plan chosen yet; TRIAL — the free period; ACTIVE — paid; EXPIRED — neither (closed). */
export type SubscriptionState = 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED';

/** What the guard lets through: OK; PLAN_REQUIRED — choose a plan first; EXPIRED — only the page «Оплата». */
export type BillingGate = 'OK' | 'PLAN_REQUIRED' | 'EXPIRED';

/** ISSUED — waits for the money; PAID — the money came (the access is extended); CANCELLED — not to be paid. */
export type InvoiceStatus = 'ISSUED' | 'PAID' | 'CANCELLED';

/** The requisites of the seller (printed on the invoices). */
export interface SellerDetails {
  name: string;
  /** ЄДРПОУ / РНОКПП. */
  code: string;
  ipn: string;
  address: string;
  iban: string;
  bank: string;
  phone: string;
  email: string;
  /** «Платник єдиного податку 3 групи» etc. */
  taxNote: string;
  vatPayer: boolean;
  signerName: string;
  signerPosition: string;
}

/** The buyer as the invoice names him. */
export interface BuyerDetails {
  name: string;
  code: string;
}

/** What the trial and the paid period are counted from. */
export interface SubscriptionTerms {
  trialUntil: string;
  paidUntil: string | null;
}

/** A plan offered on the page «Оплата». */
export interface PlanOffer {
  plan: PlanCode;
  label: string;
  /** UAH; null — not offered yet. */
  price: number | null;
  period: string;
  description: string;
}

/** One invoice as the company and the administrator see it. */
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
  /** The invoice is not paid and its term is over. */
  overdue: boolean;
  /** bank — the payment came in the statement of the bank; manual — marked by the administrator. */
  paidHow: 'bank' | 'manual' | null;
  /** Last sent by mail (ISO). */
  sentAt: string | null;
  legalEntityId: string | null;
  buyerName: string;
}

/** GET /api/billing — the page «Оплата» of the company. */
export interface BillingView {
  /** The company pays this module itself; false — through the portal or by an agreement (nothing to show). */
  required: boolean;
  state: SubscriptionState;
  plan: PlanCode | null;
  trialUntil: string | null;
  paidUntil: string | null;
  /** Days of access left (today included); null — no plan yet. */
  daysLeft: number | null;
  /** May choose the plan and see the invoices (the heads of the company). */
  canManage: boolean;
  plans: PlanOffer[];
  /** Only for the heads; the others see the state only. */
  invoices: InvoiceView[];
  /** The seller has filled in his requisites — invoices can be issued. */
  sellerReady: boolean;
  /** Payment closes the module here (production); locally it is only shown. */
  enforced: boolean;
  /** Enterprise: the request is with the administrator (ISO) — he agrees the terms and issues the invoice. */
  enterpriseRequestedAt: string | null;
  /** The bank is read by itself (twice a working day) — the page says when a payment shows up. */
  bankAuto: boolean;
}

/** The prices and the requisites (the main administrator). */
export interface BillingSettingsView {
  seller: SellerDetails;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  serviceName: string;
  invoicePrefix: string;
  dueDays: number;
  trialDays: number;
  /** The requisites an invoice needs are filled in. */
  ready: boolean;
}

/** One company in the list of the main administrator. */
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

/** MATCHED — paid an invoice; UNMATCHED — waits for the administrator; IGNORED — not a payment for this module. */
export type BankTxStatus = 'MATCHED' | 'UNMATCHED' | 'IGNORED';

/** One payment of a statement (the bank API or a file), as the matching sees it. */
export interface StatementRow {
  bookedOn: string;
  amount: number;
  payerName: string;
  payerCode: string;
  payerIban: string;
  recipientIban: string;
  recipientCode: string;
  purpose: string;
  docNumber: string;
}

/**
 * The API of the bank of the seller: the payments of its account for some days. The module reads it twice a working
 * day; a payment read again is not added twice (the fingerprint of the date, the amount, the payer and the purpose).
 */
export interface BankStatementSource {
  /** «ПриватБанк API» — shown to the administrator. */
  readonly name: string;
  fetch(fromDay: string, toDay: string): Promise<StatementRow[]>;
}

/** An open invoice as the matching sees it. */
export interface OpenInvoice {
  id: string;
  number: string;
  total: number;
  companyCode: string | null;
}

/** Which invoice a payment pays — or why none. */
export interface MatchResult {
  invoiceId: string | null;
  how?: 'number' | 'code-amount';
  note: string;
}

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
  /** The company the payer code names (a guess for the administrator). */
  companyName: string | null;
  source: 'api' | 'file';
}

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

/** GET /api/billing/vendor/bank — the reading of the bank. */
export interface BankStatusView {
  /** The bank of the seller is connected (BANK_PROVIDER and its keys) — the statement is read by itself. */
  connected: boolean;
  provider: string;
  /** «пн–пт 9:00 і 17:00 (Київ)». */
  schedule: string;
  runs: BankRunView[];
  unmatched: BankTxView[];
}

/** What a reading did. */
export interface ImportResult {
  read: number;
  /** Not to the account of the seller, or a payment for something else (the portal, another module). */
  skipped: number;
  added: number;
  duplicates: number;
  matched: number;
  unmatched: number;
}

// ── the public offer ─────────────────────────────────────────────────────────────────────────────────────────────
/** GET api/terms — the agreement accepted before work starts (public). */
export interface TermsDocument {
  version: string;
  title: string;
  intro: string;
  sections: TermsSection[];
  seller: SellerDetails;
}

export interface TermsSection {
  title: string;
  paragraphs: string[];
}

export type OfferSignatureStatus = 'PENDING' | 'SIGNED';

/** The statement of acceptance offered for signing: the exact bytes to sign, base64 (UTF-8 text). */
export interface OfferDocument {
  id: string;
  fileName: string;
  content: string;
}

/** The IIT signing widget (signing right on the page); off — a .p7s made by any KEP program. */
export interface SignWidgetConfig {
  enabled: boolean;
  scriptUrl: string;
  frameUrl: string;
}

/** GET api/terms/status — where the company of the user stands with the offer. */
export interface OfferStatus {
  version: string;
  /** The offer must be signed (a KEP check is configured and the user works in a company that is not exempt). */
  required: boolean;
  signed: boolean;
  signedAt: Date | null;
  signerName: string;
  /** The head as the company named him for the statement — who must sign («Директор Олена Коваль»). */
  headName: string;
  /** The same, apart: the form of the statement starts from them. */
  head: { name: string; position: string; address: string };
  entityName: string;
  /** The user may form the statement and add the head's signature (the head of the company). */
  canSign: boolean;
  widget: SignWidgetConfig;
}

/** What the statement of acceptance is built from. */
export interface OfferDocumentInput {
  id: string;
  createdAt: Date;
  terms: Pick<TermsDocument, 'version' | 'title' | 'intro' | 'sections'>;
  entity: { fullName: string; edrpou: string; address: string; headPosition: string; headName: string };
}
