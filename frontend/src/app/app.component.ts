import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {
  A11ySettingsService,
  UiActivityHostComponent,
  UiConfirmHostComponent,
  UiConfirmService,
  UiLongActionHostComponent,
  UiSkipLinkComponent,
  UiThemeService,
  UiToastHostComponent,
  UiToastService,
} from '@mr/ui';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSkipLinkComponent,
    UiLongActionHostComponent,
    UiActivityHostComponent,
    RouterOutlet,
    UiToastHostComponent,
    UiConfirmHostComponent,
  ],
  template: `
    <ui-skip-link />
    <router-outlet />
    @defer (when toasts.toasts().length) {
      <ui-toast-host />
    }
    @defer (when confirm.request()) {
      <ui-confirm-host />
    }
    <ui-long-action-host />
    <!-- the loaders of actions (the bar at the top) and of leaving for the portal / another module -->
    <ui-activity-host />
  `,
})
export class AppComponent {
  /** «Доступність» of the person — applied on every page, the sign-in too */
  protected readonly a11y = inject(A11ySettingsService);
  /** light or dark: the choice of the person (the whole domain), applied at once */
  protected readonly theme = inject(UiThemeService);
  protected readonly toasts = inject(UiToastService);
  protected readonly confirm = inject(UiConfirmService);
}
