import {
  A11Y_SETTINGS_URL,
  A11ySettingsService,
  UiAppSwitcherComponent,
  UiButtonLinkDirective,
  UiIconComponent,
  UiIdleHostComponent,
  UiIdleService,
  UiNavItemComponent,
  UiThemeToggleComponent,
} from '@mr/ui';
import { COPYRIGHT_TEXT, MODULE_LOGIN } from '../../shared/constants/projects.constants';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AppMarkComponent } from '../../shared/components/app-mark/app-mark.component';
import { IssueCreateComponent } from '../../shared/components/issue-create/issue-create.component';
import { MANAGER_ROLES, MODULE_TITLE } from '../../shared/constants/projects.constants';
import { BillingStateService } from '../../shared/services/billing-state.service';
import { IssueCreateService } from '../../shared/services/issue-create.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { canManageAccess, untilText } from '../../shared/utils/access.utils';
import { initials, isTyping } from '../../shared/utils/projects.utils';

/** The frame of the module: the side menu (as on the mocks) and the account; the pages inside. */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiIdleHostComponent,
    UiAppSwitcherComponent,
    UiIconComponent,
    UiThemeToggleComponent,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    AppMarkComponent,
    IssueCreateComponent,
    UiButtonLinkDirective,
    UiNavItemComponent,
  ],
  host: {
    class: 'flex min-h-screen flex-wrap',
    '(document:keydown.escape)': 'menuOpen.set(false)',
    '(document:keydown)': 'shortcut($event)',
  },
  templateUrl: './shell.component.html',
})
export class ShellComponent {
  protected readonly copyright = COPYRIGHT_TEXT;
  /** «Оплата» in the menu: a dot while a payment needs attention (red — the module is closed). */
  protected readonly billingDot = computed(() => {
    const n = this.billing.notice();
    return n ? (n.tone === 'danger' ? 'danger' : 'warning') : null;
  });
  protected readonly moduleLogin = MODULE_LOGIN;
  protected readonly session = inject(SessionService);
  protected readonly a11y = inject(A11ySettingsService);
  /** «Доступність» lives in the portal (one domain — the choice works here at once) */
  protected readonly a11yUrl = A11Y_SETTINGS_URL;
  protected readonly workspace = inject(WorkspaceService);
  protected readonly title = MODULE_TITLE;
  protected readonly menuOpen = signal(false);
  protected readonly initials = computed(() => initials(this.session.user()?.fullName));
  /** The dashboard: a manager of the legal entity, or the lead of an open project. */
  protected readonly canDashboard = computed(() => {
    const me = this.session.user();
    if (!me) return false;
    return (
      MANAGER_ROLES.includes(me.role) ||
      this.workspace.projects().some((p) => !p.archived && p.lead?.id === me.id)
    );
  });
  /** «Доступ» to the module — the heads of the company only (never in a support access: it only looks). */
  protected readonly canManageAccess = computed(() => canManageAccess(this.session.user()));
  protected readonly untilText = untilText;
  protected readonly starred = computed(() =>
    this.workspace.projects().filter((p) => p.starred && !p.archived),
  );

  protected readonly issueCreate = inject(IssueCreateService);
  /** The own payment of the company: the menu item «Оплата» and the line above the pages. */
  protected readonly billing = inject(BillingStateService);
  /** The main administrator — «Оплати модуля». */
  protected readonly isAdmin = computed(() => this.session.user()?.role === 'ADMIN');
  /** The current path — the line about the payment is not shown on «Оплата» itself. */
  private readonly url = toSignal(
    inject(Router).events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: inject(Router).url },
  );
  protected readonly billingNotice = computed(() =>
    this.session.user()?.support || this.url().startsWith('/billing')
      ? null
      : this.billing.notice(),
  );

  private readonly idle = inject(UiIdleService);

  constructor() {
    afterNextRender(() => this.idle.start({ expire: () => this.session.idleLogout() }));
    inject(DestroyRef).onDestroy(() => this.idle.stop());
    void this.workspace.load();
    void this.billing.load();
  }

  /** C (the key, in any layout) — «Створити задачу», unless the user types somewhere or a window is open. */
  protected shortcut(event: KeyboardEvent) {
    if (event.code !== 'KeyC' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (isTyping(event.target) || document.querySelector('dialog[open], [aria-modal="true"]'))
      return;
    if (!this.workspace.projects().some((p) => !p.archived)) return;
    event.preventDefault();
    this.issueCreate.open({ projectKey: this.workspace.current()?.key ?? null });
  }
}
