import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { LegalEntity } from '../../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../../config/env.js';
import type { ProjectsUser } from '../../shared/interfaces/auth.interface.js';
import type {
  BankRunView,
  BankStatusView,
  BankTxView,
  ImportResult,
  PlanCode,
  StatementRow,
} from '../../shared/interfaces/billing.interface.js';
import {
  AMOUNT_TOLERANCE,
  BANK_MAX_BACK_DAYS,
  BANK_SCHEDULE_TEXT,
  BANK_TICK_MS,
  OTHER_INVOICE_PREFIXES,
  PLAN_MONTHS,
  STATEMENT_MAX_BYTES,
} from '../billing.constants.js';
import { BillingService } from '../billing.service.js';
import { BankSyncRun } from '../entities/bank-sync-run.entity.js';
import { BankTransaction } from '../entities/bank-transaction.entity.js';
import { BillingInvoice } from '../entities/billing-invoice.entity.js';
import {
  dueSlot,
  fingerprintOf,
  foreignPrefix,
  matchPayment,
  monthsFromPurpose,
  numberKey,
  numbersIn,
  windowOf,
} from '../utils/bank-match.utils.js';
import { addDays, kyivToday } from '../utils/billing.utils.js';
import { parseStatement } from '../utils/statement.utils.js';
import { bankSourceOf } from './bank-sources.js';

/** Why a payment was not recognised — the administrator decides. */
const WHY_UNKNOWN = 'платника не знайдено серед компаній, що платять у модулі';

/**
 * The payments come by themselves: twice a working day (BANK_HOURS, Kyiv) the statement of the account of the seller
 * is read — at 9:00 the day before (on Monday — Friday to Sunday), at 17:00 today; a payment after 17:00 is read the
 * next morning. Each payment is kept once. A payment pays:
 *  1. the invoice named in its purpose (or the only open invoice of the payer of this amount);
 *  2. no invoice — a company that pays here by its ЄДРПОУ: the term from the purpose («за рік», «6 міс», «з … по …»),
 *     otherwise the plan it chose when the amount is its price; Enterprise — only by the purpose;
 * the rest waits for the main administrator. The morning reading also sends the invoices of the next period.
 */
@Injectable()
export class BankService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Bank');
  private readonly env = loadEnv();
  private readonly source = bankSourceOf(this.env);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectRepository(BankTransaction) private readonly txs: Repository<BankTransaction>,
    @InjectRepository(BankSyncRun) private readonly runs: Repository<BankSyncRun>,
    @InjectRepository(BillingInvoice) private readonly invoices: Repository<BillingInvoice>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap() {
    if (this.env.bankTick !== 'interval' || process.env['VITEST']) return;
    this.timer = setInterval(() => void this.tick().catch((err: Error) => this.log.error(err.message)), BANK_TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  get connected(): boolean {
    return !!this.source;
  }

  /**
   * The scheduled reading due now — once per slot whatever how many instances run (the slot is unique in the
   * database). null — nothing due, or already done / running.
   */
  async tick(now = new Date()): Promise<BankRunView | null> {
    const due = dueSlot(now);
    if (!due || this.running) return null;
    if (await this.runs.existsBy({ slot: due.slot })) return null;
    const last = await this.runs.findOne({ where: { source: 'api' }, order: { startedAt: 'DESC' } });
    const window = windowOf(due.hour, due.day, last?.error ? null : (last?.toDay ?? null));
    return this.run(due.slot, window, due.hour < 17);
  }

  /** The administrator: read the bank now (from the last reading to today) — the slot of this minute. */
  async syncNow(by: ProjectsUser, ip: string | null): Promise<BankRunView> {
    if (!this.source) throw new BadRequestException('Банк не підключено — завантажте файл виписки');
    const today = kyivToday();
    const last = await this.runs.findOne({ where: { source: 'api' }, order: { startedAt: 'DESC' } });
    // the first reading looks BANK_MAX_BACK_DAYS back; then — from the day the last one ended
    const from = last && !last.error ? (last.toDay < today ? last.toDay : today) : addDays(today, -BANK_MAX_BACK_DAYS);
    const stamp = new Date().toISOString().slice(5, 16).replace('T', ' ');
    const run = await this.run(`manual ${stamp}`, { from, to: today }, false);
    if (!run) throw new ConflictException('Виписка вже читається — спробуйте за хвилину');
    await this.audit.record(by, 'BANK_SYNC', 'bank_sync_run', null, [], ip);
    return run;
  }

  private async run(slot: string, window: { from: string; to: string }, renew: boolean): Promise<BankRunView | null> {
    if (!this.source || this.running) return null;
    this.running = true;
    let run: BankSyncRun;
    try {
      run = await this.runs.save(
        this.runs.create({ slot, fromDay: window.from, toDay: window.to, source: 'api', startedAt: new Date() }),
      );
    } catch {
      // another instance took this slot
      this.running = false;
      return null;
    }
    try {
      const rows = await this.source.fetch(window.from, window.to);
      Object.assign(run, await this.importRows(rows, 'api'));
      if (renew) run.renewed = await this.billing.renewDue();
    } catch (err) {
      run.error = ((err as Error).message || 'Банк не відповів').slice(0, 500);
      this.log.error(`Bank statement ${window.from}…${window.to} failed: ${run.error}`);
    } finally {
      run.finishedAt = new Date();
      await this.runs.save(run);
      this.running = false;
    }
    return this.runView(run);
  }

  /** A statement file of the bank (1C / CSV) — the same matching as the reading of the API. */
  async upload(
    file: { buffer: Buffer; size: number; originalname?: string } | undefined,
    by: ProjectsUser,
    ip: string | null,
  ): Promise<BankRunView> {
    if (!file?.buffer?.length) throw new BadRequestException('Оберіть файл виписки');
    if (file.size > STATEMENT_MAX_BYTES) throw new BadRequestException('Файл більший за 5 МБ');
    let rows: StatementRow[];
    try {
      rows = parseStatement(file.buffer).rows;
    } catch (err) {
      throw new BadRequestException((err as Error).message || 'Не вдалося прочитати виписку');
    }
    const days = rows.map((r) => r.bookedOn).sort();
    const today = kyivToday();
    const stamp = new Date().toISOString().slice(5, 16).replace('T', ' ');
    const run = this.runs.create({
      slot: `file ${stamp}`.slice(0, 20),
      fromDay: days[0] ?? today,
      toDay: days.at(-1) ?? today,
      source: 'file',
      startedAt: new Date(),
    });
    Object.assign(run, await this.importRows(rows, 'file'));
    run.finishedAt = new Date();
    await this.runs.save(run);
    await this.audit.record(by, 'BANK_STATEMENT', 'bank_sync_run', run.id, [], ip);
    return this.runView(run);
  }

  /**
   * The payments of a statement: only those to the account of the seller and for this module (another prefix —
   * the portal or another module — is skipped), each once; a recognised one pays at once.
   */
  async importRows(rows: readonly StatementRow[], source: 'api' | 'file'): Promise<ImportResult> {
    const settings = await this.billing.settings();
    const seller = settings.seller;
    const payers = await this.entities.find({ where: { billingRequired: true } });
    const byCode = new Map(payers.map((e) => [e.edrpou, e]));
    const result: ImportResult = { read: rows.length, skipped: 0, added: 0, duplicates: 0, matched: 0, unmatched: 0 };
    for (const row of rows) {
      const toSeller = row.recipientIban
        ? row.recipientIban === seller.iban
        : !row.recipientCode || row.recipientCode === seller.code;
      const mineByPrefix = numbersIn(row.purpose, settings.invoicePrefix).withPrefix.size > 0;
      const ours =
        toSeller &&
        row.payerIban !== seller.iban &&
        (mineByPrefix ||
          (byCode.has(row.payerCode) && !foreignPrefix(row.purpose, settings.invoicePrefix, OTHER_INVOICE_PREFIXES)));
      if (!ours) {
        result.skipped++;
        continue;
      }
      const fingerprint = fingerprintOf(row);
      if (await this.txs.existsBy({ fingerprint })) {
        result.duplicates++;
        continue;
      }
      const entity = byCode.get(row.payerCode) ?? null;
      const tx = await this.txs
        .save(
          this.txs.create({
            fingerprint,
            bookedOn: row.bookedOn,
            amount: row.amount,
            payerName: row.payerName.slice(0, 300),
            payerCode: row.payerCode.slice(0, 12),
            payerIban: row.payerIban.slice(0, 34),
            purpose: row.purpose.slice(0, 1000),
            docNumber: row.docNumber.slice(0, 60),
            source,
            status: 'UNMATCHED',
            legalEntityId: entity?.id ?? null,
          }),
        )
        .catch(() => null);
      if (!tx) {
        result.duplicates++;
        continue;
      }
      result.added++;
      const paid = await this.recognise(tx, row, entity, settings.invoicePrefix);
      if (paid) result.matched++;
      else result.unmatched++;
    }
    return result;
  }

  /** Pay the invoice the payment names, or one issued for the term it pays; false — waits for the administrator. */
  private async recognise(
    tx: BankTransaction,
    row: StatementRow,
    entity: LegalEntity | null,
    prefix: string,
  ): Promise<boolean> {
    const open = await this.invoices.find({ where: { status: 'ISSUED' } });
    const codes = new Map(
      (await this.entities.findBy({ id: In(open.map((i) => i.legalEntityId).filter((x): x is string => !!x)) })).map(
        (e) => [e.id, e.edrpou],
      ),
    );
    const paidNumbers = new Set(
      (await this.invoices.find({ where: { status: 'PAID' }, select: { number: true } })).map((i) =>
        numberKey(i.number),
      ),
    );
    const match = matchPayment(
      row,
      open.map((i) => ({
        id: i.id,
        number: i.number,
        total: i.total,
        companyCode: i.legalEntityId ? (codes.get(i.legalEntityId) ?? null) : null,
      })),
      prefix,
      paidNumbers,
    );
    if (match.invoiceId) {
      const inv = open.find((i) => i.id === match.invoiceId)!;
      await this.billing.pay(inv, { paidAt: row.bookedOn, how: 'bank', txId: tx.id, by: null, ip: null });
      await this.txs.update(tx.id, {
        status: 'MATCHED',
        invoiceId: inv.id,
        legalEntityId: inv.legalEntityId,
        note: match.note,
      });
      return true;
    }
    if (!entity) {
      await this.txs.update(tx.id, { note: (match.note || WHY_UNKNOWN).slice(0, 300) });
      return false;
    }
    // no invoice: the term from the purpose, otherwise the plan chosen (its price); Enterprise — the purpose only
    const sub = await this.billing.subscriptionOf(entity);
    const settings = await this.billing.settings();
    let months = monthsFromPurpose(row.purpose);
    let plan: PlanCode = sub.plan;
    let how = 'строк із призначення платежу';
    if (months === null && sub.plan !== 'ENTERPRISE') {
      const same = (p: PlanCode) => {
        const price = this.billing.planPrice(settings, p);
        return price !== null && Math.abs(price - row.amount) < AMOUNT_TOLERANCE;
      };
      const byPrice = (['MONTHLY', 'YEARLY'] as const).filter(same);
      const chosen = byPrice.find((p) => p === sub.plan) ?? byPrice[0];
      if (chosen) {
        plan = chosen;
        months = PLAN_MONTHS[chosen];
        how = `сума тарифу «${chosen === 'MONTHLY' ? 'Місячний' : 'Річний'}»`;
      }
    } else if (months !== null && sub.plan !== 'ENTERPRISE') {
      plan = months >= 12 ? 'YEARLY' : 'MONTHLY';
    }
    if (months === null || !settings.ready) {
      const why = sub.plan === 'ENTERPRISE' ? 'Enterprise: строк не вказано в призначенні' : match.note;
      await this.txs.update(tx.id, { note: (why || 'строк оплати не визначено').slice(0, 300) });
      return false;
    }
    const inv = await this.billing.issue(sub, entity, {
      plan,
      months,
      total: row.amount,
      by: null,
      ip: null,
      letter: 'none',
    });
    await this.billing.pay(inv, { paidAt: row.bookedOn, how: 'bank', txId: tx.id, by: null, ip: null });
    await this.txs.update(tx.id, {
      status: 'MATCHED',
      invoiceId: inv.id,
      note: `без рахунку: ${how} (${months} міс.)`.slice(0, 300),
    });
    return true;
  }

  // ── the administrator ────────────────────────────────────────────────────────────────────────────────────────

  async status(): Promise<BankStatusView> {
    const [runs, unmatched] = await Promise.all([
      this.runs.find({ order: { startedAt: 'DESC' }, take: 12 }),
      this.txs.find({ where: { status: 'UNMATCHED' }, order: { bookedOn: 'DESC' }, take: 200 }),
    ]);
    return {
      connected: this.connected,
      provider: this.source?.name ?? '',
      schedule: BANK_SCHEDULE_TEXT,
      runs: runs.map((r) => this.runView(r)),
      unmatched: await this.txViews(unmatched),
    };
  }

  /**
   * A payment the matching could not tie: to an open invoice, or to a company for a term (an invoice for it is
   * issued and paid at once).
   */
  async link(
    txId: string,
    target: { invoiceId?: string; legalEntityId?: string; months?: number },
    by: ProjectsUser,
    ip: string | null,
  ): Promise<BankTxView> {
    const tx = await this.txs.findOneBy({ id: txId });
    if (!tx) throw new NotFoundException('Платіж не знайдено');
    if (tx.status === 'MATCHED') throw new ConflictException('Платіж уже зараховано');
    let inv: BillingInvoice | null = null;
    if (target.invoiceId) {
      inv = await this.invoices.findOneBy({ id: target.invoiceId, status: 'ISSUED' });
      if (!inv) throw new BadRequestException('Оберіть неоплачений рахунок');
    } else if (target.legalEntityId && target.months) {
      const entity = await this.entities.findOneBy({ id: target.legalEntityId, billingRequired: true });
      if (!entity) throw new BadRequestException('Оберіть компанію, що платить у модулі');
      const sub = await this.billing.subscriptionOf(entity);
      inv = await this.billing.issue(sub, entity, {
        plan: sub.plan === 'ENTERPRISE' ? 'ENTERPRISE' : target.months >= 12 ? 'YEARLY' : 'MONTHLY',
        months: target.months,
        total: tx.amount,
        by,
        ip,
        letter: 'none',
      });
    } else throw new BadRequestException('Оберіть рахунок або компанію й строк');
    await this.billing.pay(inv, { paidAt: tx.bookedOn, how: 'bank', txId: tx.id, by, ip });
    const short = inv.total - tx.amount;
    await this.txs.update(tx.id, {
      status: 'MATCHED',
      invoiceId: inv.id,
      legalEntityId: inv.legalEntityId,
      note: short > AMOUNT_TOLERANCE ? `зараховано вручну, менше на ${short.toFixed(2)} грн` : 'зараховано вручну',
    });
    await this.audit.record(by, 'BANK_LINK', 'bank_transaction', tx.id, ['status'], ip);
    return (await this.txViews([(await this.txs.findOneBy({ id: tx.id }))!]))[0]!;
  }

  async ignore(txId: string, note: string, by: ProjectsUser, ip: string | null): Promise<BankTxView> {
    const tx = await this.txs.findOneBy({ id: txId });
    if (!tx) throw new NotFoundException('Платіж не знайдено');
    if (tx.status === 'MATCHED') throw new ConflictException('Платіж уже зараховано');
    await this.txs.update(tx.id, { status: 'IGNORED', note: (note.trim() || 'не для цього модуля').slice(0, 300) });
    await this.audit.record(by, 'BANK_IGNORE', 'bank_transaction', tx.id, ['status'], ip);
    return (await this.txViews([(await this.txs.findOneBy({ id: tx.id }))!]))[0]!;
  }

  private async txViews(rows: BankTransaction[]): Promise<BankTxView[]> {
    const codes = [...new Set(rows.map((r) => r.payerCode).filter(Boolean))];
    const ids = rows.map((r) => r.invoiceId).filter((x): x is string => !!x);
    const [entities, invoices] = await Promise.all([
      codes.length ? this.entities.findBy({ edrpou: In(codes) }) : [],
      ids.length ? this.invoices.findBy({ id: In(ids) }) : [],
    ]);
    const nameOf = new Map(entities.map((e) => [e.edrpou, e]));
    const numberOf = new Map(invoices.map((i) => [i.id, i.number]));
    return rows.map((r) => ({
      id: r.id,
      bookedOn: r.bookedOn,
      amount: r.amount,
      payerName: r.payerName,
      payerCode: r.payerCode,
      purpose: r.purpose,
      status: r.status,
      note: r.note,
      invoiceNumber: r.invoiceId ? (numberOf.get(r.invoiceId) ?? null) : null,
      legalEntityId: r.legalEntityId ?? nameOf.get(r.payerCode)?.id ?? null,
      companyName: nameOf.get(r.payerCode)?.name ?? null,
      source: r.source,
    }));
  }

  private runView(r: BankSyncRun): BankRunView {
    return {
      slot: r.slot,
      fromDay: r.fromDay,
      toDay: r.toDay,
      source: r.source,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      read: r.read,
      added: r.added,
      matched: r.matched,
      unmatched: r.unmatched,
      renewed: r.renewed,
      error: r.error,
    };
  }
}
