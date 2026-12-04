import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { delayedBusy, UiButtonComponent, UiIconComponent, UiPageLoaderComponent } from '@mr/ui';
import { AppMarkComponent } from '../../shared/components/app-mark/app-mark.component';
import { TermsDocumentComponent } from '../../shared/components/terms-document/terms-document.component';
import { COPYRIGHT_TEXT, MODULE_TITLE } from '../../shared/constants/projects.constants';
import { BillingApiService } from '../../shared/services/billing-api.service';

/** The public offer — open without signing in (the link of the sign-up page). */
@Component({
  selector: 'app-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppMarkComponent,
    RouterLink,
    UiIconComponent,
    UiButtonComponent,
    UiPageLoaderComponent,
    TermsDocumentComponent,
  ],
  host: { class: 'block min-h-dvh px-4 py-8 sm:px-6' },
  templateUrl: './offer.component.html',
})
export class OfferComponent {
  private readonly api = inject(BillingApiService);
  protected readonly title = MODULE_TITLE;
  protected readonly copyright = COPYRIGHT_TEXT;
  protected readonly doc = resource({ loader: () => this.api.terms() });
  protected readonly loading = delayedBusy(
    computed(() => this.doc.isLoading() && !this.doc.hasValue()),
  );
}
