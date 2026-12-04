import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { canManageAccess } from '../access/utils/access.utils.js';
import { AuditService } from '../audit/audit.service.js';
import { ACCESS_MANAGER_ROLES, ADMIN_ROLE } from '../auth/auth.constants.js';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../config/env.js';
import { MailService } from '../notifications/mail.service.js';
import type { Letter, MailAttachment } from '../notifications/utils/letters.utils.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type {
  BillingSettingsView,
  BillingView,
  InvoiceView,
  PlanCode,
  PlanOffer,
  SellerDetails,
  TermsDocument,
  VendorCompanyRow,
} from '../shared/interfaces/billing.interface.js';
import { TERMS_INTRO, TERMS_SECTIONS, TERMS_TITLE, TERMS_VERSION } from './terms.constants.js';
import { bankSourceOf } from './bank/bank-sources.js';
import {
  BILLING_SETTINGS_ID,
  DEFAULT_DUE_DAYS,
  DEFAULT_INVOICE_PREFIX,
  DEFAULT_SERVICE_NAME,
  DEFAULT_TRIAL_DAYS,
  EMPTY_SELLER,
  PLAN_CODES,
  PLAN_DESCRIPTIONS,
  PLAN_LABELS,
  PLAN_MONTHS,
  PLAN_PERIODS,
  RENEW_DAYS,
} from './billing.constants.js';
import type { BillingSettingsDto, VendorInvoiceDto } from './billing.dto.js';
import { BillingGateService } from './billing-gate.service.js';
import { BillingInvoice } from './entities/billing-invoice.entity.js';
import { BillingSettings } from './entities/billing-settings.entity.js';
import { BillingSubscription } from './entities/billing-subscription.entity.js';
import {
  enterpriseRequestLetter,
  invoiceIssuedLetter,
  invoicePaidLetter,
  invoiceSentLetter,
  renewLetter,
  vendorInvoiceLetter,
} from './utils/billing-letters.utils.js';
import {
  addDays,
  coveredUntil,
  daysBetween,
  daysLeft,
  formatUa,
  invoiceNumber,
  isOverdue,
  kyivToday,
  missingSellerFields,
  nextPeriod,
  paidUntilAfter,
  subscriptionState,
  trialEnd,
  vatSplit,
} from './utils/billing.utils.js';
import { invoicePdf } from './utils/invoice-pdf.utils.js';

const NOT_FOUND = 'Рахунок не знайдено';
const COMPANY_NOT_FOUND = 'Компанію не знайдено';
const MODULE_NAME = 'Керування проєктами';

/** The requisites as plain data (the DTO is a class instance). */
const sellerOf = (d: SellerDetails): SellerDetails => ({
  name: d.name,
  code: d.code,
  ipn: d.ipn,
  address: d.address,
  iban: d.iban,
  bank: d.bank,
  phone: d.phone,
  email: d.email,
  taxNote: d.taxNote,
  vatPayer: d.vatPayer,
  signerName: d.signerName,
  signerPosition: d.signerPosition,
});

/** Who issues an invoice: a person (the head, the administrator) or the module itself (null — the bank, renewal). */
interface IssueOptions {
  plan: PlanCode;
  months: number;
  total: number;
  by: ProjectsUser | null;
  ip: string | null;
  description?: string;
  /** The letter of the heads: a new invoice, or the next period before the paid one ends. */
  letter?: 'issued' | 'renew' | 'none';
}

/**
 * The own payment of the module — for a company that works with it only: it chooses a plan and gets an invoice
 * (by mail too, with the PDF); the payment comes from the statement of the bank by itself (BankService) or is marked
 * by the main administrator — that extends the access. Before the paid period ends the next invoice comes by itself.
 * The page «Оплата» shows the company where it stands: the free period, paid until, every invoice and its status.
 */
@Injectable()
export class BillingService {
  private readonly log = new Logger(BillingService.name);
  private readonly env = loadEnv();
  private readonly bankAuto = !!bankSourceOf(this.env);

  constructor(
    @InjectRepository(BillingSubscription) private readonly subs: Repository<BillingSubscription>,
    @InjectRepository(BillingInvoice) private readonly invoices: Repository<BillingInvoice>,
    @InjectRepository(BillingSettings) private readonly settingsRepo: Repository<BillingSettings>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly gate: BillingGateService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  // ── the prices and the requisites ─────────────────────────────────────────────────────────────────────────────

  private async settingsRow(): Promise<BillingSettings> {
    const found = await this.settingsRepo.findOneBy({ id: BILLING_SETTINGS_ID });
    if (found) return found;
    await this.settingsRepo
      .createQueryBuilder()
      .insert()
      .values({
        id: BILLING_SETTINGS_ID,
        serviceName: DEFAULT_SERVICE_NAME,
        invoicePrefix: DEFAULT_INVOICE_PREFIX,
        dueDays: DEFAULT_DUE_DAYS,
        trialDays: DEFAULT_TRIAL_DAYS,
      })
      .orIgnore()
      .execute();
    return this.settingsRepo.findOneByOrFail({ id: BILLING_SETTINGS_ID });
  }

  private settingsView(row: BillingSettings): BillingSettingsView {
    const seller: SellerDetails = { ...EMPTY_SELLER, ...row.seller };
    return {
      seller,
      monthlyPrice: row.monthlyPrice,
      yearlyPrice: row.yearlyPrice,
      serviceName: row.serviceName || DEFAULT_SERVICE_NAME,
      invoicePrefix: row.invoicePrefix,
      dueDays: row.dueDays,
      trialDays: row.trialDays,
      ready: missingSellerFields(seller).length === 0,
    };
  }

  async settings(): Promise<BillingSettingsView> {
    return this.settingsView(await this.settingsRow());
  }

  /** The public offer: the text of the edition in force and the seller from the settings. */
  async terms(): Promise<TermsDocument> {
    const { seller } = await this.settings();
    return {
      version: TERMS_VERSION,
      title: TERMS_TITLE,
      intro: TERMS_INTRO.replace('{seller}', seller.name || 'Виконавець'),
      sections: TERMS_SECTIONS,
      seller,
    };
  }

  async updateSettings(dto: BillingSettingsDto, by: ProjectsUser, ip: string | null): Promise<BillingSettingsView> {
    const row = await this.settingsRow();
    row.seller = sellerOf(dto.seller);
    row.monthlyPrice = dto.monthlyPrice ?? null;
    row.yearlyPrice = dto.yearlyPrice ?? null;
    row.serviceName = dto.serviceName || DEFAULT_SERVICE_NAME;
    row.invoicePrefix = dto.invoicePrefix;
    row.dueDays = dto.dueDays;
    row.trialDays = dto.trialDays;
    row.updatedBy = by.email;
    await this.settingsRepo.save(row);
    await this.audit.record(by, 'BILLING_SETTINGS', 'billing_settings', null, ['seller', 'prices'], ip);
    return this.settingsView(row);
  }

  /** The price of a plan; null — not offered (Enterprise — always as agreed). */
  planPrice(settings: BillingSettingsView, plan: PlanCode): number | null {
    if (plan === 'ENTERPRISE') return null;
    return plan === 'MONTHLY' ? settings.monthlyPrice : settings.yearlyPrice;
  }

  private plans(view: BillingSettingsView): PlanOffer[] {
    return PLAN_CODES.map((plan) => ({
      plan,
      label: PLAN_LABELS[plan],
      price: this.planPrice(view, plan),
      period: PLAN_PERIODS[plan],
      description: PLAN_DESCRIPTIONS[plan],
    }));
  }

  // ── the company ───────────────────────────────────────────────────────────────────────────────────────────────

  invoiceView(i: BillingInvoice, today = kyivToday()): InvoiceView {
    return {
      id: i.id,
      number: i.number,
      plan: i.plan,
      periodFrom: i.periodFrom,
      periodTo: i.periodTo,
      issuedAt: i.issuedAt,
      dueDate: i.dueDate,
      total: i.total,
      vatAmount: i.vatAmount,
      status: i.status,
      paidAt: i.paidAt,
      overdue: isOverdue(i.status, i.dueDate, today),
      paidHow: i.paidHow ?? null,
      sentAt: i.sentAt?.toISOString() ?? null,
      legalEntityId: i.legalEntityId,
      buyerName: i.buyer?.name ?? '',
    };
  }

  private async entityOf(user: ProjectsUser): Promise<LegalEntity> {
    const entity = user.legalEntityId ? await this.entities.findOneBy({ id: user.legalEntityId }) : null;
    if (!entity) throw new NotFoundException(COMPANY_NOT_FOUND);
    return entity;
  }

  /** The page «Оплата»: the state for everybody of the company, the plans and the invoices for its heads. */
  async view(user: ProjectsUser): Promise<BillingView> {
    const today = kyivToday();
    const entity = await this.entityOf(user);
    const [sub, settings] = await Promise.all([this.subs.findOneBy({ legalEntityId: entity.id }), this.settings()]);
    const canManage = entity.billingRequired && canManageAccess(user) && !user.support;
    const seesInvoices = canManage || user.role === ADMIN_ROLE;
    const invoices =
      entity.billingRequired && seesInvoices
        ? await this.invoices.find({
            where: { legalEntityId: entity.id },
            order: { issuedAt: 'DESC', sequence: 'DESC' },
            take: 200,
          })
        : [];
    return {
      required: entity.billingRequired,
      state: subscriptionState(sub, today),
      plan: sub?.plan ?? null,
      trialUntil: sub?.trialUntil ?? null,
      paidUntil: sub?.paidUntil ?? null,
      daysLeft: daysLeft(sub, today),
      canManage,
      plans: this.plans(settings),
      invoices: invoices.map((i) => this.invoiceView(i, today)),
      sellerReady: settings.ready,
      enforced: this.gate.enforced,
      enterpriseRequestedAt: sub?.enterpriseRequestedAt?.toISOString() ?? null,
      bankAuto: this.bankAuto,
    };
  }

  private assertManager(user: ProjectsUser, entity: LegalEntity) {
    if (!entity.billingRequired) {
      throw new BadRequestException('Ваша компанія оплачує модуль через портал — тариф тут обирати не потрібно');
    }
    if (!canManageAccess(user) || user.support) throw new ForbiddenException('Тариф обирає керівник компанії');
  }

  private price(settings: BillingSettingsView, plan: PlanCode): number {
    if (plan === 'ENTERPRISE') {
      throw new BadRequestException('Рахунок за тарифом Enterprise виставляє адміністратор після погодження умов');
    }
    const price = this.planPrice(settings, plan);
    if (price === null) {
      throw new BadRequestException('Цей тариф ще недоступний — оберіть інший або зверніться до продавця');
    }
    return price;
  }

  /**
   * The plan of the company: the free period starts with the payment here (sign-up / the switch of the
   * administrator); MONTHLY / YEARLY — an invoice for the next period at once (an unpaid one of the old plan is
   * cancelled); ENTERPRISE — a request: the administrator agrees the terms and issues the invoice himself.
   */
  async choosePlan(user: ProjectsUser, plan: PlanCode, note: string, ip: string | null): Promise<BillingView> {
    const entity = await this.entityOf(user);
    this.assertManager(user, entity);
    const settings = await this.settings();
    const price = plan === 'ENTERPRISE' ? null : this.price(settings, plan);
    let sub = await this.subs.findOneBy({ legalEntityId: entity.id });
    const before = sub?.plan ?? null;
    if (!sub) {
      const since = entity.billingSince ?? kyivToday();
      sub = this.subs.create({ legalEntityId: entity.id, plan, trialUntil: trialEnd(since, settings.trialDays) });
    }
    sub.plan = plan;
    if (plan === 'ENTERPRISE') {
      sub.enterpriseRequestedAt = new Date();
      sub.enterpriseNote = note.trim();
    }
    sub = await this.subs.save(sub);
    this.gate.forget(entity.id);
    if (before !== plan) await this.audit.record(user, 'BILLING_PLAN', 'billing_subscription', sub.id, ['plan'], ip);
    if (plan === 'ENTERPRISE') {
      if (settings.seller.email) {
        await this.send([settings.seller.email], enterpriseRequestLetter(entity.name, entity.edrpou));
      }
    } else if (settings.ready && price !== null) {
      await this.invoices.update({ subscriptionId: sub.id, status: 'ISSUED' }, { status: 'CANCELLED' });
      await this.issue(sub, entity, { plan, months: PLAN_MONTHS[plan], total: price, by: user, ip });
    }
    return this.view(user);
  }

  /** An invoice for the next period of the plan; one already waiting is returned instead. */
  async renew(user: ProjectsUser, ip: string | null): Promise<InvoiceView> {
    const entity = await this.entityOf(user);
    this.assertManager(user, entity);
    const sub = await this.subs.findOneBy({ legalEntityId: entity.id });
    if (!sub) throw new BadRequestException('Спершу оберіть тариф');
    const open = await this.invoices.findOneBy({ subscriptionId: sub.id, status: 'ISSUED' });
    if (open) return this.invoiceView(open);
    const settings = await this.settings();
    if (!settings.ready) {
      throw new BadRequestException('Продавець ще не заповнив реквізити — рахунок буде доступний згодом');
    }
    const total = this.price(settings, sub.plan);
    const months = PLAN_MONTHS[sub.plan as Exclude<PlanCode, 'ENTERPRISE'>];
    return this.invoiceView(await this.issue(sub, entity, { plan: sub.plan, months, total, by: user, ip }));
  }

  /** The invoice of the company or of the administrator; not found — the same answer as for a stranger. */
  private async ownInvoice(id: string, user: ProjectsUser): Promise<BillingInvoice> {
    const inv = await this.invoices.findOneBy({ id });
    const own = !!inv && inv.legalEntityId === user.legalEntityId && canManageAccess(user);
    if (!inv || !(own || user.role === ADMIN_ROLE)) throw new NotFoundException(NOT_FOUND);
    return inv;
  }

  /** The PDF of an invoice: the heads of its company and the main administrator. */
  async invoiceFile(id: string, user: ProjectsUser) {
    const inv = await this.ownInvoice(id, user);
    return { buffer: await invoicePdf(inv, MODULE_NAME), filename: `Рахунок ${inv.number}.pdf` };
  }

  /**
   * The invoice by mail with its PDF: to an address given (an accountant who pays) or to the heads of the company.
   * The heads of the company and the main administrator; only an unpaid one.
   */
  async sendInvoice(id: string, to: string | undefined, user: ProjectsUser, ip: string | null) {
    const inv = await this.ownInvoice(id, user);
    if (user.support && user.role !== ADMIN_ROLE) throw new ForbiddenException('Сервісний доступ — лише перегляд');
    if (inv.status !== 'ISSUED') throw new BadRequestException('Надіслати можна лише неоплачений рахунок');
    if (!this.env.appUrl || !this.mail.on) throw new BadRequestException('Пошту модуля не налаштовано (SMTP_URL)');
    const recipients = to ? [to.trim().toLowerCase()] : await this.managerEmails(inv.legalEntityId);
    if (!recipients.length) throw new BadRequestException('Немає кому надіслати — вкажіть email');
    const letter = invoiceSentLetter(inv, inv.buyer?.name ?? '', this.pageUrl());
    await this.send(recipients, letter, [await this.attachment(inv)]);
    inv.sentAt = new Date();
    await this.invoices.update(inv.id, { sentAt: inv.sentAt });
    await this.audit.record(user, 'BILLING_SENT', 'billing_invoice', inv.id, ['sent_at'], ip);
    return { sentTo: recipients.length, invoice: this.invoiceView(inv) };
  }

  // ── the main administrator ────────────────────────────────────────────────────────────────────────────────────

  /** Every company of the module: who pays here, the state, the unpaid and overdue invoices, Enterprise requests. */
  async companies(): Promise<VendorCompanyRow[]> {
    const today = kyivToday();
    const [entities, subs, open] = await Promise.all([
      this.entities.find({ order: { name: 'ASC' } }),
      this.subs.find(),
      this.invoices.find({ where: { status: 'ISSUED' }, select: { id: true, legalEntityId: true, dueDate: true } }),
    ]);
    const subOf = new Map(subs.map((s) => [s.legalEntityId, s]));
    return entities.map((e) => {
      const s = subOf.get(e.id) ?? null;
      const mine = open.filter((i) => i.legalEntityId === e.id);
      return {
        legalEntityId: e.id,
        name: e.name,
        edrpou: e.edrpou,
        source: e.source,
        billingRequired: e.billingRequired,
        billingSince: e.billingSince,
        plan: s?.plan ?? null,
        state: subscriptionState(s, today),
        trialUntil: s?.trialUntil ?? null,
        paidUntil: s?.paidUntil ?? null,
        unpaidInvoices: mine.length,
        overdueInvoices: mine.filter((i) => i.dueDate < today).length,
        enterpriseRequestedAt: s?.enterpriseRequestedAt?.toISOString() ?? null,
        enterpriseNote: s?.enterpriseNote ?? '',
      };
    });
  }

  private async company(id: string): Promise<LegalEntity> {
    const entity = await this.entities.findOneBy({ id });
    if (!entity) throw new NotFoundException(COMPANY_NOT_FOUND);
    return entity;
  }

  /** The company pays this module itself (on) or through the portal / an agreement (off). */
  async setRequired(id: string, required: boolean, by: ProjectsUser, ip: string | null): Promise<VendorCompanyRow> {
    const entity = await this.company(id);
    if (entity.billingRequired !== required) {
      await this.entities.update(id, {
        billingRequired: required,
        billingSince: required ? (entity.billingSince ?? kyivToday()) : entity.billingSince,
      });
      this.gate.forget(id);
      await this.audit.record(by, 'BILLING_REQUIRED', 'legal_entity', id, ['billing_required'], ip);
    }
    return this.row(id);
  }

  private async row(id: string): Promise<VendorCompanyRow> {
    const row = (await this.companies()).find((r) => r.legalEntityId === id);
    if (!row) throw new NotFoundException(COMPANY_NOT_FOUND);
    return row;
  }

  /** A longer free period (agreed with the client); the company without a plan gets one (monthly). */
  async extendTrial(id: string, until: string, by: ProjectsUser, ip: string | null): Promise<VendorCompanyRow> {
    const entity = await this.company(id);
    if (!entity.billingRequired) throw new BadRequestException('Спершу увімкніть для компанії оплату в модулі');
    const sub =
      (await this.subs.findOneBy({ legalEntityId: id })) ?? this.subs.create({ legalEntityId: id, plan: 'MONTHLY' });
    sub.trialUntil = until;
    await this.subs.save(sub);
    this.gate.forget(id);
    await this.audit.record(by, 'BILLING_TRIAL', 'billing_subscription', sub.id, ['trial_until'], ip);
    return this.row(id);
  }

  async vendorInvoices(legalEntityId?: string): Promise<InvoiceView[]> {
    const today = kyivToday();
    const rows = await this.invoices.find({
      where: legalEntityId ? { legalEntityId } : {},
      order: { issuedAt: 'DESC', sequence: 'DESC' },
      take: 500,
    });
    return rows.map((i) => this.invoiceView(i, today));
  }

  /** The subscription of a company that pays here — created (monthly, its free period) when it has none yet. */
  async subscriptionOf(entity: LegalEntity): Promise<BillingSubscription> {
    const found = await this.subs.findOneBy({ legalEntityId: entity.id });
    if (found) return found;
    const settings = await this.settings();
    return this.subs.save(
      this.subs.create({
        legalEntityId: entity.id,
        plan: 'MONTHLY',
        trialUntil: trialEnd(entity.billingSince ?? kyivToday(), settings.trialDays),
      }),
    );
  }

  /** An invoice by hand: Enterprise or special terms — any amount, 1–36 months; the heads get it by mail. */
  async vendorInvoice(id: string, dto: VendorInvoiceDto, by: ProjectsUser, ip: string | null): Promise<InvoiceView> {
    const entity = await this.company(id);
    if (!entity.billingRequired) throw new BadRequestException('Спершу увімкніть для компанії оплату в модулі');
    const settings = await this.settings();
    if (!settings.ready) {
      throw new BadRequestException(`Заповніть реквізити продавця: ${missingSellerFields(settings.seller).join(', ')}`);
    }
    const sub = await this.subscriptionOf(entity);
    const inv = await this.issue(sub, entity, {
      plan: sub.plan,
      months: dto.months,
      total: dto.total,
      by,
      ip,
      description: dto.description,
    });
    return this.invoiceView(inv);
  }

  /** The administrator marks the money came (a payment the bank did not show: cash, another account). */
  async markPaid(
    invoiceId: string,
    paidAt: string | undefined,
    by: ProjectsUser,
    ip: string | null,
  ): Promise<InvoiceView> {
    const inv = await this.invoices.findOneBy({ id: invoiceId });
    if (!inv) throw new NotFoundException(NOT_FOUND);
    const today = kyivToday();
    if (paidAt && (paidAt > today || paidAt < inv.issuedAt)) {
      throw new BadRequestException(`Дата оплати — від ${formatUa(inv.issuedAt)} до сьогодні`);
    }
    return this.invoiceView(await this.pay(inv, { paidAt: paidAt ?? today, how: 'manual', txId: null, by, ip }));
  }

  /**
   * The invoice paid: the access goes on to the end of its period (never shortened), the plan follows the invoice,
   * the heads get a letter. The bank (BankService) and the administrator — the same way.
   */
  async pay(
    inv: BillingInvoice,
    p: { paidAt: string; how: 'bank' | 'manual'; txId: string | null; by: ProjectsUser | null; ip: string | null },
  ): Promise<BillingInvoice> {
    if (inv.status !== 'ISSUED') throw new BadRequestException('Оплаченим можна позначити лише виставлений рахунок');
    if (!inv.subscriptionId) throw new BadRequestException('Компанію цього рахунку видалено');
    const sub = await this.subs.findOneBy({ id: inv.subscriptionId });
    if (!sub) throw new BadRequestException('Компанію цього рахунку видалено');
    inv.status = 'PAID';
    inv.paidAt = p.paidAt;
    inv.paidHow = p.how;
    inv.bankTransactionId = p.txId;
    sub.paidUntil = paidUntilAfter(sub.paidUntil, inv.periodTo);
    sub.plan = inv.plan;
    await this.db.transaction(async (m) => {
      await m.save(inv);
      await m.save(sub);
    });
    this.gate.forget(sub.legalEntityId);
    await this.audit.record(
      p.by,
      p.how === 'bank' ? 'BILLING_PAID_BANK' : 'BILLING_PAID',
      'billing_invoice',
      inv.id,
      ['status', 'paid_until'],
      p.ip,
    );
    if (inv.legalEntityId) {
      await this.toManagers(inv.legalEntityId, invoicePaidLetter(inv, sub.paidUntil, this.pageUrl()));
    }
    return inv;
  }

  async cancel(invoiceId: string, by: ProjectsUser, ip: string | null): Promise<InvoiceView> {
    const inv = await this.invoices.findOneBy({ id: invoiceId });
    if (!inv) throw new NotFoundException(NOT_FOUND);
    if (inv.status !== 'ISSUED') throw new BadRequestException('Скасувати можна лише неоплачений рахунок');
    inv.status = 'CANCELLED';
    await this.invoices.save(inv);
    await this.audit.record(by, 'BILLING_CANCEL', 'billing_invoice', inv.id, ['status'], ip);
    return this.invoiceView(inv);
  }

  /**
   * The next period before the paid one ends: a company of a monthly or yearly plan whose access ends within
   * RENEW_DAYS and has no invoice waiting gets the invoice by mail (the morning reading of the bank runs it).
   */
  async renewDue(today = kyivToday()): Promise<number> {
    const settings = await this.settings();
    if (!settings.ready) return 0;
    const [subs, open, entities] = await Promise.all([
      this.subs.find(),
      this.invoices.find({ where: { status: 'ISSUED' }, select: { id: true, subscriptionId: true } }),
      this.entities.find({ where: { billingRequired: true } }),
    ]);
    const waiting = new Set(open.map((i) => i.subscriptionId));
    const entityOf = new Map(entities.map((e) => [e.id, e]));
    let issued = 0;
    for (const sub of subs) {
      const entity = entityOf.get(sub.legalEntityId);
      if (!entity || sub.plan === 'ENTERPRISE' || waiting.has(sub.id)) continue;
      const left = daysBetween(today, coveredUntil(sub));
      if (left < 0 || left > RENEW_DAYS) continue;
      const total = this.planPrice(settings, sub.plan);
      if (total === null) continue;
      await this.issue(sub, entity, {
        plan: sub.plan,
        months: PLAN_MONTHS[sub.plan as Exclude<PlanCode, 'ENTERPRISE'>],
        total,
        by: null,
        ip: null,
        letter: 'renew',
      });
      issued++;
    }
    return issued;
  }

  // ── issuing ──────────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * A new invoice with the next number of the year (one at a time — a lock per year); the parties are copied in;
   * the heads get it by mail with the PDF, the seller learns of an invoice the company took itself.
   */
  async issue(sub: BillingSubscription, entity: LegalEntity, o: IssueOptions): Promise<BillingInvoice> {
    const settings = await this.settings();
    const today = kyivToday();
    const period = nextPeriod(sub, today, o.months);
    const amounts = vatSplit(o.total, settings.seller.vatPayer);
    const year = Number(today.slice(0, 4));
    const line =
      o.description?.trim() ||
      `${settings.serviceName}, тариф «${PLAN_LABELS[o.plan]}», період з ${formatUa(period.from)} по ${formatUa(period.to)}`;
    const saved = await this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`billing_invoices:${year}`]);
      const last = await m
        .getRepository(BillingInvoice)
        .createQueryBuilder('i')
        .select('COALESCE(MAX(i.sequence), 0)', 'max')
        .where('i.year = :year', { year })
        .getRawOne<{ max: number | string }>();
      const sequence = Number(last?.max ?? 0) + 1;
      return m.getRepository(BillingInvoice).save(
        m.getRepository(BillingInvoice).create({
          year,
          sequence,
          number: invoiceNumber(settings.invoicePrefix, year, sequence),
          subscriptionId: sub.id,
          legalEntityId: entity.id,
          plan: o.plan,
          periodFrom: period.from,
          periodTo: period.to,
          description: line,
          ...amounts,
          issuedAt: today,
          dueDate: addDays(today, settings.dueDays),
          status: 'ISSUED',
          seller: settings.seller,
          buyer: { name: entity.name, code: entity.edrpou },
          createdBy: o.by?.email ?? 'система',
        }),
      );
    });
    await this.audit.record(
      o.by,
      o.by ? 'BILLING_INVOICE' : 'BILLING_INVOICE_AUTO',
      'billing_invoice',
      saved.id,
      ['number', 'total'],
      o.ip,
    );
    const kind = o.letter ?? 'issued';
    if (kind !== 'none') {
      const letter =
        kind === 'renew'
          ? renewLetter(saved, coveredUntil(sub), this.pageUrl())
          : invoiceIssuedLetter(saved, this.pageUrl());
      if (await this.toManagers(entity.id, letter, [await this.attachment(saved)])) {
        saved.sentAt = new Date();
        await this.invoices.update(saved.id, { sentAt: saved.sentAt });
      }
    }
    if (settings.seller.email && o.by && o.by.role !== ADMIN_ROLE) {
      await this.send([settings.seller.email], vendorInvoiceLetter(saved, entity.name, entity.edrpou));
    }
    return saved;
  }

  private async attachment(inv: BillingInvoice): Promise<MailAttachment> {
    return {
      filename: `Рахунок ${inv.number}.pdf`,
      content: await invoicePdf(inv, MODULE_NAME),
      contentType: 'application/pdf',
    };
  }

  private pageUrl() {
    return `${this.env.appUrl}billing`;
  }

  private async managerEmails(legalEntityId: string | null): Promise<string[]> {
    if (!legalEntityId) return [];
    const heads = await this.accounts.find({
      where: { legalEntityId, isActive: true, role: In([...ACCESS_MANAGER_ROLES]) },
      select: { email: true },
    });
    return heads.map((h) => h.email);
  }

  /** The heads of the company (active) — they pay. true — the letter went to somebody. */
  private async toManagers(legalEntityId: string, letter: Letter, attachments: MailAttachment[] = []) {
    return this.send(await this.managerEmails(legalEntityId), letter, attachments);
  }

  private async send(to: string[], letter: Letter, attachments: MailAttachment[] = []): Promise<boolean> {
    if (!to.length) return false;
    if (!this.env.appUrl || !this.mail.on) {
      this.log.warn('Email not sent: SMTP_URL / APP_URL is not configured');
      return false;
    }
    let sent = false;
    for (const email of to) {
      await this.mail
        .sendAccount(email, letter, attachments)
        .then(() => (sent = true))
        .catch((err: Error) => this.log.error(`Email not sent: ${err.message}`));
    }
    return sent;
  }
}
