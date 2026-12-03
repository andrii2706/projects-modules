import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiConfirmService,
  UiIconComponent,
  UiPageLoaderComponent,
  UiToastService,
} from '@mr/ui';
import {
  BANK_AUTO_TEXT,
  BANK_MANUAL_TEXT,
  INVOICE_BADGES,
  INVOICE_LABELS,
  PLAN_LABELS,
  STATE_BADGES,
  STATE_LABELS,
} from '../../shared/constants/billing.constants';
import type { BillingView, PlanCode, PlanOffer } from '../../shared/interfaces/billing.interface';
import { BillingApiService } from '../../shared/services/billing-api.service';
import { BillingStateService } from '../../shared/services/billing-state.service';
import { SessionService } from '../../shared/services/session.service';
import { accessUntil, formatUah, invoiceNote, openInvoice } from '../../shared/utils/billing.utils';
import { apiMessage, plural, uaDate } from '../../shared/utils/projects.utils';

/**
 * «Оплата»: a company that pays this module itself sees where it stands — the free period, paid until, every
 * invoice and whether it is paid. Its heads choose the plan, download the invoices and ask for the next one; the
 * others see the state only. A company of the portal pays there — the page says so.
 */
@Component({
  selector: 'app-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiAlertComponent,
    UiIconComponent,
    UiPageLoaderComponent,
    UiButtonComponent,
    UiButtonLinkDirective,
  ],
  templateUrl: './billing.component.html',
})
export class BillingComponent {
  private readonly api = inject(BillingApiService);
  private readonly state = inject(BillingStateService);
  private readonly confirm = inject(UiConfirmService);
  private readonly toast = inject(UiToastService);
  protected readonly session = inject(SessionService);

  protected readonly billing = resource({
    loader: async () => {
      const view = await this.api.view();
      this.state.set(view);
      return view;
    },
  });
  protected readonly loading = delayedBusy(
    computed(() => this.billing.isLoading() && !this.billing.hasValue()),
  );
  protected readonly view = computed<BillingView | null>(() =>
    this.billing.hasValue() ? this.billing.value() : null,
  );
  protected readonly until = computed(() => {
    const v = this.view();
    return v ? accessUntil(v) : null;
  });
  protected readonly open = computed(() => openInvoice(this.view()?.invoices ?? []));
  protected readonly busy = signal<PlanCode | 'renew' | null>(null);
  protected readonly error = signal('');
  protected readonly enterpriseNote = signal('');
  protected readonly sendTo = signal('');
  protected readonly sending = signal(false);
  protected readonly bankAutoText = BANK_AUTO_TEXT;
  protected readonly bankManualText = BANK_MANUAL_TEXT;

  protected readonly stateLabels = STATE_LABELS;
  protected readonly stateBadges = STATE_BADGES;
  protected readonly invoiceLabels = INVOICE_LABELS;
  protected readonly invoiceBadges = INVOICE_BADGES;
  protected readonly planLabels = PLAN_LABELS;
  protected readonly formatUah = formatUah;
  protected readonly uaDate = uaDate;
  protected readonly invoiceNote = invoiceNote;
  protected readonly pdfUrl = (id: string) => this.api.pdfUrl(id);
  protected readonly daysText = (n: number) => plural(n, ['день', 'дні', 'днів']);

  /** «29.11.2026, 14:05». */
  protected sentText(iso: string): string {
    return new Date(iso).toLocaleString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Kyiv',
    });
  }

  protected planDisabled(p: PlanOffer): boolean {
    const v = this.view();
    if (p.plan === 'ENTERPRISE') return !!v?.enterpriseRequestedAt;
    return p.price === null || v?.plan === p.plan;
  }

  /** The button of a plan: the current one, another one, or not offered. */
  protected planAction(p: PlanOffer): string {
    const v = this.view();
    if (p.plan === 'ENTERPRISE')
      return v?.enterpriseRequestedAt ? 'Заявку надіслано' : 'Залишити заявку';
    if (p.price === null) return 'Ще недоступний';
    if (!v?.plan) return `Обрати «${p.label}»`;
    return v.plan === p.plan ? 'Ваш тариф' : `Перейти на «${p.label}»`;
  }

  protected async choose(p: PlanOffer) {
    const v = this.view();
    if (!v?.canManage || this.planDisabled(p) || this.busy()) return;
    if (p.plan === 'ENTERPRISE') {
      await this.run(p.plan, async () => {
        const view = await this.api.choose('ENTERPRISE', this.enterpriseNote());
        this.billing.set(view);
        this.state.set(view);
        this.toast.success('Заявку Enterprise надіслано — адміністратор зв’яжеться з вами.');
      });
      return;
    }
    if (v.plan) {
      const ok = await this.confirm.confirm({
        title: `Перейти на тариф «${p.label}»?`,
        text: this.open()
          ? `Неоплачений рахунок № ${this.open()!.number} буде скасовано, натомість прийде новий на ${formatUah(p.price)}.`
          : `Прийде рахунок на ${formatUah(p.price)} ${p.period} — на наступний період.`,
        confirmLabel: `Перейти на «${p.label}»`,
        icon: 'info',
      });
      if (!ok) return;
    }
    this.busy.set(p.plan);
    this.error.set('');
    try {
      const view = await this.api.choose(p.plan);
      this.billing.set(view);
      this.state.set(view);
      const inv = openInvoice(view.invoices);
      this.toast.success(
        inv
          ? `Тариф «${p.label}». Рахунок № ${inv.number} — завантажте його нижче.`
          : `Тариф «${p.label}» обрано.`,
      );
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося обрати тариф'));
    } finally {
      this.busy.set(null);
    }
  }

  /** The invoice by mail with its PDF. */
  protected async send(id: string, event: Event) {
    event.preventDefault();
    if (this.sending()) return;
    this.sending.set(true);
    this.error.set('');
    try {
      const res = await this.api.send(id, this.sendTo());
      this.billing.reload();
      this.toast.success(
        this.sendTo().trim()
          ? `Рахунок надіслано на ${this.sendTo().trim()}.`
          : `Рахунок надіслано керівникам компанії (${res.sentTo}).`,
      );
      this.sendTo.set('');
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося надіслати рахунок'));
    } finally {
      this.sending.set(false);
    }
  }

  private async run(key: PlanCode | 'renew', action: () => Promise<void>) {
    this.busy.set(key);
    this.error.set('');
    try {
      await action();
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося виконати'));
    } finally {
      this.busy.set(null);
    }
  }

  protected async renew() {
    if (this.busy()) return;
    this.busy.set('renew');
    this.error.set('');
    try {
      const inv = await this.api.renew();
      this.billing.reload();
      this.toast.success(
        `Рахунок № ${inv.number} на ${formatUah(inv.total)} — завантажте його нижче.`,
      );
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося отримати рахунок'));
    } finally {
      this.busy.set(null);
    }
  }
}
