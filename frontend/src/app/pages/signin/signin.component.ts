import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { AppMarkComponent } from '../../shared/components/app-mark/app-mark.component';
import { refusalText } from '../../shared/utils/access.utils';
import { ssoUrl } from '../../shared/utils/projects.utils';
import { UiButtonLinkDirective } from '@mr/ui';

/**
 * The entrance from the portal. A refused entrance (?reason=…) is told
 * plainly; otherwise the browser goes to the portal's entrance by itself.
 */
@Component({
  selector: 'app-signin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppMarkComponent, UiButtonLinkDirective],
  host: { class: 'flex min-h-screen items-center justify-center p-4' },
  template: `
    <div class="card w-full max-w-md p-8 text-center">
      <app-mark class="mx-auto" [size]="48" />
      <h1 class="mt-4 text-[22px] font-semibold">Керування проєктами</h1>
      @if (refusal(); as text) {
        <p class="mt-2 text-sm text-muted" role="alert">{{ text }}</p>
      } @else {
        <p class="mt-2 text-sm text-muted">Сеанс завершився — вхід через портал.</p>
      }
      <a uiButton="primary" class="mt-6 w-full" [href]="entry()">Увійти через портал</a>
      <a uiButton="ghost" class="mt-2 w-full" href="/projects/login">Увійти паролем модуля</a>
    </div>
  `,
})
export class SignInComponent {
  readonly reason = input<string>();
  readonly next = input<string>();
  /** A refused entrance (?reason=sso|no-access|inactive|company|support) is told plainly. */
  protected readonly refusal = computed(() => refusalText(this.reason()));
  protected readonly entry = computed(() => ssoUrl(`/projects${this.next() || '/'}`));

  constructor() {
    // in the browser only, once the query parameters are bound
    afterNextRender(() => {
      if (!this.refusal()) window.location.assign(this.entry());
    });
  }
}
