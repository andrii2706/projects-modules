import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiConfirmService,
  UiDateInputComponent,
  UiIconComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiSkeletonListComponent,
  UiToastService,
} from '@mr/ui';
import {
  EMPTY_SELLER,
  INVOICE_BADGES,
  INVOICE_LABELS,
  PLAN_LABELS,
  SELLER_FIELDS,
  STATE_BADGES,
  STATE_LABELS,
} from '../../shared/constants/billing.constants';
import type {
  BankRunView,
  BankTxView,
  BillingSettingsView,
  InvoiceView,
  SellerDetails,
  VendorCompanyRow,
  VendorInvoiceForm,
} from '../../shared/interfaces/billing.interface';
import { BillingApiService } from '../../shared/services/billing-api.service';
import { SessionService } from '../../shared/services/session.service';
import { formatUah, invoiceNote } from '../../shared/utils/billing.utils';
import { apiMessage, todayIso, uaDate } from '../../shared/utils/projects.utils';

type SettingsForm = Omit<BillingSettingsView, 'ready'>;

const EMPTY_SETTINGS: SettingsForm = {
  seller: EMPTY_SELLER,
  monthlyPrice: null,
  yearlyPrice: null,
  serviceName: '',
  invoicePrefix: '',
  dueDays: 5,
  trialDays: 14,
};

/**
 * «Оплати модуля» of the main administrator: which companies pay this module themselves (registered here, or
 * switched over), the requisites and the prices of the invoices, every invoice — marked paid when the money comes
 * (the company sees it at once on its «Оплата» and gets a letter).
 */
@Component({
  selector: 'app-vendor-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiAlertComponent,
    UiSelectComponent,
    UiDateInputComponent,
    UiIconComponent,
    UiPageLoaderComponent,
    UiSkeletonListComponent,
    UiButtonComponent,
    UiButtonLinkDirective,
  ],
  templateUrl: './vendor-billing.component.html',
})
export class VendorBillingComponent {
  private readonly api = inject(BillingApiService);
  private readonly confirm = inject(UiConfirmService);
  private readonly toast = inject(UiToastService);
  protected readonly session = inject(SessionService);

  protected readonly allowed = computed(() => this.session.user()?.role === 'ADMIN');
  protected readonly companies = resource({
    params: () => (this.allowed() ? true : undefined),
    loader: () => this.api.companies(),
  });
  protected readonly settings = resource({
    params: () => (this.allowed() ? true : undefined),
    loader: () => this.api.settings(),
  });
  protected readonly loading = delayedBusy(
    computed(() => this.companies.isLoading() && !this.companies.hasValue()),
  );
  /** The reading of the bank: connected or not, the last readings, the payments not recognised. */
  protected readonly bank = resource({
    params: () => (this.allowed() ? true : undefined),
    loader: () => this.api.bank(),
  });
  protected readonly bankLoading = delayedBusy(
    computed(() => this.bank.isLoading() && !this.bank.hasValue()),
  );
  /** The choice of the administrator for each payment not recognised: the company and the months. */
  protected readonly linkTo = signal<Record<string, { company: string; months: number }>>({});

  /** The company opened below the list; none — the unpaid invoices of all. */
  protected readonly selected = signal<string | null>(null);
  protected readonly invoices = resource({
    params: () => (this.allowed() ? { company: this.selected() } : undefined),
    loader: ({ params }) => this.api.invoices(params.company ?? undefined),
  });
  protected readonly invoicesLoading = delayedBusy(computed(() => this.invoices.isLoading()));
  protected readonly shownInvoices = computed(() => {
    const all = this.invoices.hasValue() ? this.invoices.value() : [];
    return this.selected() ? all : all.filter((i) => i.status === 'ISSUED');
  });
  protected readonly company = computed(
    () =>
      (this.companies.hasValue() ? this.companies.value() : []).find(
        (c) => c.legalEntityId === this.selected(),
      ) ?? null,
  );
  protected readonly paying = computed(() =>
    (this.companies.hasValue() ? this.companies.value() : []).filter((c) => c.billingRequired),
  );
  /** The companies a payment from the bank can be tied to. */
  protected readonly companyItems = computed(() =>
    this.paying().map((c) => ({ value: c.legalEntityId, label: c.name })),
  );
  protected readonly others = computed(() =>
    (this.companies.hasValue() ? this.companies.value() : []).filter((c) => !c.billingRequired),
  );

  protected readonly form = linkedSignal<SettingsForm>(() =>
    this.settings.hasValue()
      ? structuredClone(this.settings.value())
      : structuredClone(EMPTY_SETTINGS),
  );
  protected readonly settingsOpen = linkedSignal(
    () => this.settings.hasValue() && !this.settings.value().ready,
  );
  protected readonly savingSettings = signal(false);
  protected readonly settingsError = signal('');

  protected readonly trialUntil = signal('');
  protected readonly invoiceForm = signal<VendorInvoiceForm>({
    months: 1,
    total: 0,
    description: '',
  });
  protected readonly paidOn = signal<Record<string, string>>({});
  protected readonly busy = signal<string | null>(null);
  protected readonly actionError = signal('');

  protected readonly sellerFields = SELLER_FIELDS;
  protected readonly stateLabels = STATE_LABELS;
  protected readonly stateBadges = STATE_BADGES;
  protected readonly invoiceLabels = INVOICE_LABELS;
  protected readonly invoiceBadges = INVOICE_BADGES;
  protected readonly planLabels = PLAN_LABELS;
  protected readonly formatUah = formatUah;
  protected readonly uaDate = uaDate;
  protected readonly invoiceNote = invoiceNote;
  protected readonly today = todayIso();
  protected readonly pdfUrl = (id: string) => this.api.pdfUrl(id);

  // ── the bank ─────────────────────────────────────────────────────────────────────────────────────────────────

  protected runTime(iso: string): string {
    return new Date(iso).toLocaleString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Kyiv',
    });
  }

  /** «29.11, 15:28 · банк · нових 2, зараховано 1, чекають 1». */
  protected runText(r: BankRunView): string {
    const head = `${this.runTime(r.startedAt)} · ${r.source === 'file' ? 'файл' : 'банк'}`;
    if (r.error) return `${head} · ${r.error}`;
    const parts = [`нових ${r.added}`, `зараховано ${r.matched}`];
    if (r.unmatched) parts.push(`чекають ${r.unmatched}`);
    if (r.renewed) parts.push(`рахунків на продовження ${r.renewed}`);
    return `${head} · ${parts.join(', ')}`;
  }

  protected linkOf(tx: BankTxView): { company: string; months: number } {
    return this.linkTo()[tx.id] ?? { company: tx.legalEntityId ?? '', months: 1 };
  }

  protected setCompany(tx: BankTxView, company: string) {
    this.linkTo.update((m) => ({ ...m, [tx.id]: { ...this.linkOf(tx), company } }));
  }

  protected setLink(tx: BankTxView, key: 'company' | 'months', event: Event) {
    const raw = (event.target as HTMLInputElement | HTMLSelectElement).value;
    const current = this.linkOf(tx);
    this.linkTo.update((m) => ({
      ...m,
      [tx.id]: {
        ...current,
        [key]: key === 'months' ? Math.max(1, Math.min(36, Number(raw) || 1)) : raw,
      },
    }));
  }

  protected async syncNow() {
    await this.run('sync', async () => {
      const run = await this.api.syncNow();
      this.bank.reload();
      this.companies.reload();
      this.invoices.reload();
      this.toast.success(
        run.error
          ? `Банк не відповів: ${run.error}`
          : `Виписку прочитано: нових оплат ${run.added}, зараховано ${run.matched}, чекають ${run.unmatched}.`,
      );
    });
  }

  protected async upload(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.run('upload', async () => {
      const run = await this.api.upload(file);
      this.bank.reload();
      this.companies.reload();
      this.invoices.reload();
      this.toast.success(
        `Виписку «${file.name}» прочитано: нових оплат ${run.added}, зараховано ${run.matched}, чекають ${run.unmatched}.`,
      );
    });
  }

  protected async linkTx(tx: BankTxView) {
    const target = this.linkOf(tx);
    if (!target.company) {
      this.actionError.set('Оберіть компанію, за яку ця оплата');
      return;
    }
    const company = this.paying().find((c) => c.legalEntityId === target.company);
    const ok = await this.confirm.confirm({
      title: `Зарахувати ${formatUah(tx.amount)} від ${tx.payerName || 'платника'}?`,
      text: `Компанії «${company?.name ?? ''}» буде виставлено й одразу оплачено рахунок на ${target.months} міс. — доступ подовжиться.`,
      confirmLabel: 'Зарахувати оплату',
      icon: 'info',
    });
    if (!ok) return;
    await this.run(tx.id, async () => {
      await this.api.link(tx.id, { legalEntityId: target.company, months: target.months });
      this.bank.reload();
      this.companies.reload();
      this.invoices.reload();
      this.toast.success('Оплату зараховано.');
    });
  }

  protected async ignoreTx(tx: BankTxView) {
    const ok = await this.confirm.confirm({
      title: 'Це оплата не за модуль?',
      text: `${formatUah(tx.amount)} від ${tx.payerName || 'платника'} зникне зі списку й нічого не оплатить.`,
      confirmLabel: 'Не за модуль',
      tone: 'warning',
      icon: 'alert',
    });
    if (!ok) return;
    await this.run(tx.id, async () => {
      await this.api.ignore(tx.id, 'не за модуль');
      this.bank.reload();
    });
  }

  protected async sendInvoice(i: InvoiceView) {
    await this.run(`send-${i.id}`, async () => {
      const res = await this.api.send(i.id, '', true);
      this.invoices.update((list) => list?.map((x) => (x.id === i.id ? res.invoice : x)));
      this.toast.success(`Рахунок № ${i.number} надіслано керівникам компанії (${res.sentTo}).`);
    });
  }

  protected open(c: VendorCompanyRow) {
    this.selected.set(this.selected() === c.legalEntityId ? null : c.legalEntityId);
    this.trialUntil.set(c.trialUntil ?? '');
    this.invoiceForm.set({ months: 1, total: 0, description: '' });
    this.actionError.set('');
  }

  // ── the requisites and the prices ────────────────────────────────────────────────────────────────────────────

  protected setSeller(key: keyof SellerDetails, event: Event) {
    const el = event.target as HTMLInputElement;
    const value = key === 'vatPayer' ? el.checked : el.value;
    this.form.update((f) => ({ ...f, seller: { ...f.seller, [key]: value } }));
  }

  protected setPrice(key: 'monthlyPrice' | 'yearlyPrice', event: Event) {
    const raw = (event.target as HTMLInputElement).value.replace(',', '.').trim();
    this.form.update((f) => ({ ...f, [key]: raw === '' ? null : Number(raw) }));
  }

  protected setNumber(key: 'dueDays' | 'trialDays', event: Event) {
    const n = Number((event.target as HTMLInputElement).value);
    this.form.update((f) => ({ ...f, [key]: Number.isFinite(n) ? Math.round(n) : 0 }));
  }

  protected setText(key: 'serviceName' | 'invoicePrefix', event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected async saveSettings(event: Event) {
    event.preventDefault();
    if (this.savingSettings()) return;
    this.savingSettings.set(true);
    this.settingsError.set('');
    try {
      const saved = await this.api.saveSettings(this.form());
      this.settings.set(saved);
      this.toast.success(
        saved.ready ? 'Реквізити й ціни збережено.' : 'Збережено. Заповніть обов’язкові реквізити.',
      );
    } catch (err) {
      this.settingsError.set(apiMessage(err, 'Не вдалося зберегти'));
    } finally {
      this.savingSettings.set(false);
    }
  }

  // ── the companies ────────────────────────────────────────────────────────────────────────────────────────────

  private replaceRow(row: VendorCompanyRow) {
    this.companies.update((list) =>
      list?.map((c) => (c.legalEntityId === row.legalEntityId ? row : c)),
    );
  }

  protected async toggleRequired(c: VendorCompanyRow) {
    const on = !c.billingRequired;
    const ok = await this.confirm.confirm({
      title: on
        ? `Увімкнути оплату в модулі для «${c.name}»?`
        : `Вимкнути оплату в модулі для «${c.name}»?`,
      text: on
        ? 'Компанія платитиме за «Керування проєктами» тут: обере тариф, отримає рахунок, побачить оплату на сторінці «Оплата». Пробний період почнеться сьогодні.'
        : 'Компанія більше не платитиме тут — модуль не закриватиметься через оплату в ньому. Рахунки залишаться в історії.',
      confirmLabel: on ? 'Увімкнути оплату' : 'Вимкнути оплату',
      tone: on ? 'brand' : 'warning',
      icon: 'building',
    });
    if (!ok) return;
    await this.run(`req-${c.legalEntityId}`, async () => {
      this.replaceRow(await this.api.setRequired(c.legalEntityId, on));
      this.toast.success(on ? 'Оплату в модулі увімкнено.' : 'Оплату в модулі вимкнено.');
    });
  }

  protected async extendTrial(c: VendorCompanyRow) {
    const until = this.trialUntil();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) {
      this.actionError.set('Вкажіть дату, до якої діє пробний період');
      return;
    }
    await this.run('trial', async () => {
      this.replaceRow(await this.api.extendTrial(c.legalEntityId, until));
      this.toast.success(`Пробний період — до ${uaDate(until)}.`);
    });
  }

  protected setInvoice(key: keyof VendorInvoiceForm, event: Event) {
    const raw = (event.target as HTMLInputElement).value;
    const value = key === 'description' ? raw : Number(raw.replace(',', '.'));
    this.invoiceForm.update((f) => ({ ...f, [key]: value }));
  }

  protected async issue(c: VendorCompanyRow, event: Event) {
    event.preventDefault();
    await this.run('issue', async () => {
      const inv = await this.api.issue(c.legalEntityId, this.invoiceForm());
      this.invoiceForm.set({ months: 1, total: 0, description: '' });
      this.invoices.reload();
      this.companies.reload();
      this.toast.success(
        `Рахунок № ${inv.number} на ${formatUah(inv.total)} виставлено — компанії надіслано лист.`,
      );
    });
  }

  // ── the invoices ─────────────────────────────────────────────────────────────────────────────────────────────

  protected paidDate(i: InvoiceView): string {
    return this.paidOn()[i.id] ?? this.today;
  }

  /** The day of the payment: not before the invoice and not in the future. */
  protected setPaidDate(i: InvoiceView, value: string) {
    const issued = i.issuedAt.slice(0, 10);
    const day = !value
      ? this.today
      : value > this.today
        ? this.today
        : value < issued
          ? issued
          : value;
    this.paidOn.update((m) => ({ ...m, [i.id]: day }));
  }

  protected async markPaid(i: InvoiceView) {
    const paidAt = this.paidDate(i);
    const ok = await this.confirm.confirm({
      title: `Позначити рахунок № ${i.number} оплаченим?`,
      text: `${i.buyerName}: ${formatUah(i.total)}, оплата ${uaDate(paidAt)}. Доступ подовжиться до ${uaDate(i.periodTo)}, компанія побачить це на сторінці «Оплата» й отримає лист.`,
      confirmLabel: 'Позначити оплаченим',
      icon: 'info',
    });
    if (!ok) return;
    await this.run(i.id, async () => {
      const saved = await this.api.markPaid(i.id, paidAt);
      this.invoices.update((list) => list?.map((x) => (x.id === saved.id ? saved : x)));
      this.companies.reload();
      this.toast.success(`Рахунок № ${saved.number} оплачено.`);
    });
  }

  protected async cancel(i: InvoiceView) {
    const ok = await this.confirm.confirm({
      title: `Скасувати рахунок № ${i.number}?`,
      text: `${i.buyerName} більше не потрібно його оплачувати. Скасування не можна відмінити — за потреби виставте новий.`,
      confirmLabel: 'Скасувати рахунок',
      cancelLabel: 'Залишити',
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    await this.run(i.id, async () => {
      const saved = await this.api.cancel(i.id);
      this.invoices.update((list) => list?.map((x) => (x.id === saved.id ? saved : x)));
      this.companies.reload();
      this.toast.success(`Рахунок № ${saved.number} скасовано.`);
    });
  }

  private async run(key: string, action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(key);
    this.actionError.set('');
    try {
      await action();
    } catch (err) {
      const text = apiMessage(err, 'Не вдалося виконати');
      this.actionError.set(text);
      this.toast.error(text);
    } finally {
      this.busy.set(null);
    }
  }
}
