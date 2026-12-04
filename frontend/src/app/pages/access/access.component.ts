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
  UiConfirmService,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { COMPANY_ROLE_ITEMS, INVITATION_DAYS } from '../../shared/constants/access.constants';
import type {
  AccessAccount,
  AccessInvitation,
  CompanyRole,
  InviteForm,
} from '../../shared/interfaces/access.interface';
import { AccessApiService } from '../../shared/services/access-api.service';
import { SessionService } from '../../shared/services/session.service';
import { canManageAccess, roleLabel, whenText } from '../../shared/utils/access.utils';
import { apiMessage, fieldErrorsOf } from '../../shared/utils/projects.utils';
import { CompanyPickerComponent } from '../../shared/components/company-picker/company-picker.component';
import { CompanyScopeService } from '../../shared/services/company-scope.service';

/**
 * «Доступ» (the heads of the company): who of the company is in this module. Nobody gets in from the portal
 * on his own — a head invites him here by the email he has on the portal; the role and the company are
 * those given here, never those of the portal. Below — when the main administrator looked in, and why.
 */
@Component({
  selector: 'app-access',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyPickerComponent,
    UiPageLoaderComponent,
    UiAlertComponent,
    UiSelectComponent,
    UiButtonComponent,
  ],
  templateUrl: './access.component.html',
})
export class AccessComponent {
  /** The main administrator has no company: this page of one company waits for his choice (never a 409). */
  protected readonly scope = inject(CompanyScopeService);
  private readonly api = inject(AccessApiService);
  private readonly toast = inject(UiToastService);
  private readonly confirm = inject(UiConfirmService);
  private readonly session = inject(SessionService);

  protected readonly roles = COMPANY_ROLE_ITEMS;
  protected readonly days = INVITATION_DAYS;
  protected readonly roleLabel = roleLabel;
  protected readonly whenText = whenText;
  protected readonly allowed = computed(() => canManageAccess(this.session.user()));

  protected readonly access = resource({
    params: () => (this.allowed() ? this.scope.params() : undefined),
    loader: () => this.api.list(),
  });
  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  protected readonly loading = delayedBusy(
    computed(
      () =>
        this.allowed() && !this.scope.missing() && !this.access.error() && !this.access.hasValue(),
    ),
  );

  protected readonly form = signal<InviteForm>({ email: '', role: 'HR' });
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly inviting = signal(false);
  /** The row being changed right now (its buttons wait). */
  protected readonly busyId = signal<string | null>(null);

  protected setEmail(event: Event) {
    this.form.update((f) => ({ ...f, email: (event.target as HTMLInputElement).value }));
  }

  protected setRole(role: CompanyRole) {
    this.form.update((f) => ({ ...f, role }));
    this.errors.update((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'role')));
  }

  protected async invite(event: Event) {
    event.preventDefault();
    if (this.inviting()) return;
    const email = this.form().email.trim();
    if (!email) {
      this.errors.set({ email: 'Вкажіть email, з яким людина входить на портал' });
      return;
    }
    this.inviting.set(true);
    this.errors.set({});
    this.formError.set('');
    try {
      const sent = await this.api.invite({ ...this.form(), email });
      this.form.set({ email: '', role: this.form().role });
      this.access.reload();
      this.toast.success(`Запрошено ${sent.email} — ${roleLabel(sent.role).toLowerCase()}`);
    } catch (err) {
      const fields = fieldErrorsOf(err);
      if (Object.keys(fields).length) this.errors.set(fields);
      else this.formError.set(apiMessage(err));
    } finally {
      this.inviting.set(false);
    }
  }

  protected async revoke(invitation: AccessInvitation) {
    const yes = await this.confirm.confirm({
      title: `Скасувати запрошення ${invitation.email}?`,
      text: 'Людина не зможе зайти в модуль, доки її не запросять знову.',
      confirmLabel: 'Скасувати запрошення',
      cancelLabel: 'Залишити',
      tone: 'danger',
      icon: 'user',
    });
    if (yes)
      await this.run(invitation.id, () => this.api.revoke(invitation.id), 'Запрошення скасовано');
  }

  protected async changeRole(account: AccessAccount, role: CompanyRole) {
    if (role === account.role) return;
    await this.run(
      account.id,
      () => this.api.update(account.id, { role }),
      `${account.fullName}: ${roleLabel(role).toLowerCase()}`,
    );
  }

  protected async toggle(account: AccessAccount) {
    if (account.isActive) {
      const yes = await this.confirm.confirm({
        title: `Вимкнути доступ для ${account.fullName}?`,
        text: 'Поточна сесія завершиться одразу, вхід з порталу буде закрито. Увімкнути можна будь-коли.',
        confirmLabel: 'Вимкнути доступ',
        tone: 'warning',
        icon: 'lock',
      });
      if (!yes) return;
    }
    await this.run(
      account.id,
      () => this.api.update(account.id, { isActive: !account.isActive }),
      account.isActive ? 'Доступ вимкнено' : 'Доступ увімкнено',
    );
  }

  private async run(id: string, action: () => Promise<unknown>, done: string) {
    this.busyId.set(id);
    try {
      await action();
      this.access.reload();
      this.toast.success(done);
    } catch (err) {
      this.toast.error(apiMessage(err));
      this.access.reload();
    } finally {
      this.busyId.set(null);
    }
  }
}
