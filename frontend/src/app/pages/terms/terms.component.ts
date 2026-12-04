import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiPageLoaderComponent,
  UiToastService,
} from '@mr/ui';
import { KepSignComponent } from '../../shared/components/kep-sign/kep-sign.component';
import { TermsDocumentComponent } from '../../shared/components/terms-document/terms-document.component';
import type {
  OfferDocument,
  OfferHeadForm,
  OfferPageData,
} from '../../shared/interfaces/billing.interface';
import { BillingApiService } from '../../shared/services/billing-api.service';
import { BillingStateService } from '../../shared/services/billing-state.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { apiMessage, uaDate } from '../../shared/utils/projects.utils';

/** The words of a head as the statement names him: «Прізвище Ім’я По батькові». */
const FULL_NAME = /^\S+(\s+\S+)+$/;

/**
 * «Оферта»: the company starts working when its head signs the statement of acceptance with his qualified
 * e-signature (KEP). The head names himself in the statement, forms it and signs it right here (the IIT widget) or
 * with any KEP program (a .p7s); the other people of the company wait for him.
 */
@Component({
  selector: 'app-terms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiAlertComponent,
    UiButtonComponent,
    UiPageLoaderComponent,
    TermsDocumentComponent,
    KepSignComponent,
  ],
  templateUrl: './terms.component.html',
})
export class TermsComponent {
  private readonly api = inject(BillingApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(UiToastService);
  private readonly workspace = inject(WorkspaceService);
  private readonly billing = inject(BillingStateService);
  private readonly injector = inject(Injector);
  protected readonly session = inject(SessionService);

  protected readonly page = resource<OfferPageData, unknown>({
    loader: async () => {
      const [terms, status] = await Promise.all([this.api.terms(), this.api.offerStatus()]);
      return { terms, status };
    },
  });
  protected readonly loading = delayedBusy(
    computed(() => this.page.isLoading() && !this.page.hasValue()),
  );
  protected readonly data = computed(() => (this.page.hasValue() ? this.page.value() : null));
  protected readonly uaDate = uaDate;

  /** The head as the statement will name him: what the company has, otherwise the signed-in head himself. */
  protected readonly head = linkedSignal<OfferHeadForm>(() => {
    const saved = this.data()?.status.head;
    if (saved?.name) return { ...saved };
    return {
      name: this.session.user()?.fullName ?? '',
      position: saved?.position || 'Директор',
      address: saved?.address ?? '',
    };
  });
  protected readonly touched = signal(false);
  protected readonly problems = computed(() => {
    const h = this.head();
    return {
      name: FULL_NAME.test(h.name.trim()) ? '' : 'Вкажіть прізвище, ім’я та по батькові керівника',
      position: h.position.trim().length >= 2 ? '' : 'Вкажіть посаду керівника',
    };
  });

  protected readonly document = signal<OfferDocument | null>(null);
  protected readonly forming = signal(false);
  protected readonly checking = signal(false);
  protected readonly rechecking = signal(false);

  protected setHead(field: keyof OfferHeadForm, value: string) {
    this.head.update((h) => ({ ...h, [field]: value }));
  }

  protected async form(event?: Event) {
    event?.preventDefault();
    this.touched.set(true);
    const p = this.problems();
    if (p.name || p.position || this.forming()) return;
    this.forming.set(true);
    try {
      this.document.set(await this.api.offerDocument(this.head()));
      // the form is gone: the reader goes on with the signing, not from the top of the page
      this.focus('offer-sign-h');
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося сформувати документ'));
    } finally {
      this.forming.set(false);
    }
  }

  /** Back to the form of the statement (another head, a typo). */
  protected changeHead() {
    this.document.set(null);
    this.focus('offer-head');
  }

  private focus(id: string) {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }

  protected async onSigned(signature: string) {
    const doc = this.document();
    if (!doc || this.checking()) return;
    this.checking.set(true);
    try {
      await this.api.signOffer(doc.id, signature);
      this.toast.success('Оферту підписано КЕП керівника');
      this.document.set(null);
      await this.opened();
    } catch (err) {
      this.toast.error(apiMessage(err, 'Підпис не прийнято'));
    } finally {
      this.checking.set(false);
    }
  }

  /** The head may have signed meanwhile (the others wait for him). */
  protected async check() {
    if (this.rechecking()) return;
    this.rechecking.set(true);
    try {
      const user = await this.session.refresh();
      if (user?.termsAccepted !== false) await this.opened();
      else this.page.reload();
    } finally {
      this.rechecking.set(false);
    }
  }

  /** The module is open now: the frame reads the projects and the payment anew, the start page opens. */
  private async opened() {
    await this.session.refresh();
    void this.workspace.load(true);
    void this.billing.load();
    await this.router.navigateByUrl('/');
  }
}
