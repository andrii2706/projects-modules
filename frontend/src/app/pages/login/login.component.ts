import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import type { ModuleAction } from '../../../platform/contracts/apps';
import {
  isLoginChallenge,
  type SessionUser,
  type TwoFactorSetup,
} from '../../../platform/contracts/session';
import { NgTemplateOutlet } from '@angular/common';
import { AppMarkComponent } from '../../shared/components/app-mark/app-mark.component';
import {
  COPYRIGHT_TEXT,
  MODULE_BASE,
  MODULE_FEATURES,
  MODULE_HEADLINE,
  MODULE_TITLE,
} from '../../shared/constants/projects.constants';
import { LoginPreviewComponent } from './login-preview/login-preview.component';
import type {
  AuthOptions,
  LoginStep,
  ModuleLoginChallenge,
} from '../../shared/interfaces/auth.interface';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { PortalAuthService } from '../../shared/services/portal-auth.service';
import { apiMessage, markModuleEntry, ssoUrl } from '../../shared/utils/projects.utils';
import { RouterLink } from '@angular/router';
import {
  UiActivityService,
  UiAlertComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  uiGroupedSecret,
  UiIconButtonComponent,
  uiIsCodeLike,
  UiLeaveDirective,
  uiNormalizeCode,
  UiQrCodeComponent,
  uiRecoveryCodesText,
  uiSaveText,
} from '@mr/ui';

/** The module id in the access answer of the portal. */
const THIS_MODULE = 'projects';

/**
 * The sign-in page of the module (it is sold on its own as well): its own accounts — the password, the code from the
 * phone (set up on the first sign-in); then the page the user came for opens. Where the portal is there, «Увійти
 * через портал» takes the account of the portal instead (a one-time ticket — the same account of this module).
 */
@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiLeaveDirective,
    AppMarkComponent,
    UiAlertComponent,
    LoginPreviewComponent,
    NgTemplateOutlet,
    UiQrCodeComponent,
    RouterLink,
    UiButtonComponent,
    UiButtonLinkDirective,
    UiIconButtonComponent,
  ],
  host: { class: 'flex min-h-dvh' },
  templateUrl: './login.component.html',
})
export class LoginComponent {
  private readonly auth = inject(ModuleAuthService);
  private readonly portalAuth = inject(PortalAuthService);
  private readonly activity = inject(UiActivityService);

  /** ?next=/projects/p/PV — the page to open after signing in. */
  readonly next = input<string>();
  /** ?blocked=1 — signed in to the portal, but this module is closed for the account. */
  readonly blocked = input<string>();
  /** ?portal=off — the portal did not answer (this server could not reach its API). */
  readonly portal = input<string>();
  /** ?idle=1 — signed out after 10 minutes without activity (came in through this page, not from the portal). */
  readonly idle = input<string>();
  /** ?registered=1&email=… — the company was just registered (a stage without mail): the first sign-in. */
  readonly registered = input<string>();
  readonly registeredEmail = input<string>('', { alias: 'email' });

  protected readonly title = MODULE_TITLE;
  protected readonly features = MODULE_FEATURES;
  protected readonly headline = MODULE_HEADLINE;
  protected readonly copyright = COPYRIGHT_TEXT;
  protected readonly groupedSecret = uiGroupedSecret;

  protected readonly step = signal<LoginStep>('password');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly touched = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** ?portal=off: the portal did not answer — told as a state, not as a mistake of the user. */
  protected readonly portalDown = signal(false);

  private readonly ticket = signal('');
  protected readonly setup = signal<TwoFactorSetup | null>(null);
  protected readonly code = signal('');
  protected readonly recovery = signal(false);
  protected readonly recoveryCodes = signal<string[]>([]);
  protected readonly saved = signal(false);
  private readonly pendingUser = signal<SessionUser | null>(null);

  protected readonly newPassword = signal('');
  protected readonly repeatPassword = signal('');
  /** The password is a temporary one of the main administrator: one's own first, then the code from the phone. */
  protected readonly temporary = signal(false);

  /** What the page offers besides the password: the portal, the sign-up of a company. */
  protected readonly options = signal<AuthOptions>({ portal: false, signup: false });

  protected readonly blockedMessage = signal('');
  protected readonly blockedAction = signal<ModuleAction | null>(null);

  protected readonly emailProblem = computed(() => {
    const v = this.email().trim();
    if (!v) return 'Вкажіть email';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Вкажіть email у форматі name@company.ua';
  });
  protected readonly passwordProblem = computed(() => (this.password() ? '' : 'Вкажіть пароль'));
  protected readonly codeReady = computed(() =>
    this.step() === 'setup'
      ? /^\d{6}$/.test(uiNormalizeCode(this.code()))
      : uiIsCodeLike(this.code()),
  );
  protected readonly changeProblem = computed(() => {
    if (this.newPassword().length < 12) return 'Новий пароль — щонайменше 12 символів';
    if (this.newPassword() === this.password()) return 'Новий пароль має відрізнятися від старого';
    return this.newPassword() === this.repeatPassword() ? '' : 'Паролі не збігаються';
  });

  constructor() {
    // in the browser only, once the query parameters are bound
    afterNextRender(() => {
      const email = this.registeredEmail()?.trim();
      if (email && !this.email()) this.email.set(email);
      if (this.portal() === 'off') this.portalDown.set(true);
      else if (this.blocked()) void this.showBlocked();
      this.auth
        .options()
        .then((o) => this.options.set(o))
        .catch(() => undefined);
    });
  }

  /** «Увійти через портал»: the account of the portal; «Вийти» then comes back to this page. */
  protected viaPortal() {
    markModuleEntry();
    this.activity.leave('Портал', 'portal');
    window.location.assign(ssoUrl(this.target()));
  }

  /** The page to come back to: a page of this module only. */
  private target(): string {
    const next = this.next();
    return next && next.startsWith(MODULE_BASE) ? next : MODULE_BASE;
  }

  protected async submit(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    if (this.emailProblem() || this.passwordProblem() || this.busy()) return;
    this.portalDown.set(false);
    this.busy.set(true);
    try {
      const answer = await this.auth.login(this.email(), this.password());
      if (isLoginChallenge(answer)) await this.second(answer as ModuleLoginChallenge);
      else this.after(answer as SessionUser);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося увійти'));
      // a wrong password is typed again
      if (err instanceof HttpErrorResponse && err.status === 401) {
        this.password.set('');
        this.touched.set(false);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async second(challenge: ModuleLoginChallenge) {
    this.ticket.set(challenge.ticket);
    this.code.set('');
    this.recovery.set(false);
    if (challenge.twoFactor === 'PASSWORD') {
      // a temporary password of the main administrator: one's own before the code from the phone
      this.temporary.set(true);
      this.newPassword.set('');
      this.repeatPassword.set('');
      this.touched.set(false);
      this.step.set('change');
      return;
    }
    if (challenge.twoFactor === 'CODE') {
      this.step.set('code');
      return;
    }
    this.setup.set(await this.auth.loginSetup(challenge.ticket));
    this.step.set('setup');
  }

  /** The code step and the setup step share the form: the code from the app (or a recovery code). */
  protected async sendCode(event: Event) {
    event.preventDefault();
    if (!this.codeReady() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const code = uiNormalizeCode(this.code());
    try {
      if (this.step() === 'setup') {
        const { user, recoveryCodes } = await this.auth.loginEnable(this.ticket(), code);
        this.pendingUser.set(user);
        this.recoveryCodes.set(recoveryCodes);
        this.step.set('codes');
      } else {
        this.after(await this.auth.loginCode(this.ticket(), code));
      }
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося увійти'));
      this.code.set('');
      if (/Увійдіть ще раз|заблоковано/.test(this.error())) this.back(false);
    } finally {
      this.busy.set(false);
    }
  }

  protected saveCodes() {
    uiSaveText(
      uiRecoveryCodesText(this.recoveryCodes(), this.email()),
      'Резервні коди — Облік персоналу.txt',
    );
  }

  protected codesSaved() {
    const user = this.pendingUser();
    if (user) this.after(user);
  }

  protected toggleRecovery() {
    this.recovery.update((v) => !v);
    this.code.set('');
    this.error.set('');
  }

  /** Signed in (the session of this module is set): a temporary password is changed first, then the page. */
  private after(user: SessionUser) {
    if (user.mustChangePassword) {
      this.newPassword.set('');
      this.repeatPassword.set('');
      this.touched.set(false);
      this.step.set('change');
      return;
    }
    this.activity.leave(MODULE_TITLE, 'projects');
    window.location.assign(this.target());
  }

  protected async changePassword(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    if (this.changeProblem() || this.busy()) return;
    this.busy.set(true);
    try {
      if (this.temporary()) {
        // the sign-in goes on: the code from the phone (or setting it up) with the new ticket
        const next = await this.auth.loginPassword(this.ticket(), this.newPassword());
        this.temporary.set(false);
        this.password.set(this.newPassword());
        await this.second(next);
        return;
      }
      this.after(await this.auth.changePassword(this.password(), this.newPassword()));
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося змінити пароль'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Why the module is closed for the account (no payment, the offer not signed, not connected …). */
  private async showBlocked() {
    this.step.set('blocked');
    try {
      const { modules } = await this.portalAuth.access();
      const state = modules.find((m) => m.id === THIS_MODULE);
      this.blockedMessage.set(
        state?.message ||
          'Модуль не підключено для вашого облікового запису — зверніться до керівника юрособи.',
      );
      this.blockedAction.set(state?.action ?? null);
    } catch {
      // the session of the portal is gone — sign in again
      this.step.set('password');
    }
  }

  /** Another account: the session of the portal ends, the form is empty again. */
  protected async otherAccount() {
    await this.portalAuth.logout();
    this.back();
  }

  protected back(clearError = true) {
    this.step.set('password');
    this.temporary.set(false);
    this.ticket.set('');
    this.setup.set(null);
    this.code.set('');
    this.password.set('');
    this.touched.set(false);
    if (clearError) this.error.set('');
  }
}
