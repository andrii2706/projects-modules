import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiIconComponent,
  UiMenuComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiTableComponent,
  UiToastService,
  type MenuAction,
  type SelectOption,
} from '@mr/ui';
import {
  ADMIN_ROLE,
  ADMIN_ROLE_ITEMS,
  ADMIN_USERS_PAGE,
  BADGE_TONES,
  USER_COLUMNS,
  USER_STATUS_ITEMS,
} from '../../../shared/constants/admin.constants';
import type {
  AdminUserForm,
  AdminUserRow,
  AdminUsersQuery,
  AdminUserStatus,
  IssuedPassword,
} from '../../../shared/interfaces/admin.interface';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { CompanyScopeService } from '../../../shared/services/company-scope.service';
import { roleLabel } from '../../../shared/utils/access.utils';
import { kyivDateTime, pageText, userBadges } from '../../../shared/utils/admin.utils';
import { apiMessage, fieldErrorsOf } from '../../../shared/utils/projects.utils';
import { loaded } from '../../../shared/utils/resource.utils';

/** An action that waits for the confirmation on the page. */
type PendingAction = 'block' | 'reset-2fa' | 'reset-password';

const CONFIRM: Record<PendingAction, { title: string; text: string; button: string }> = {
  block: {
    title: 'Заблокувати «{name}»?',
    text: 'Усі сеанси завершаться одразу, увійти не вийде, доки ви не розблокуєте обліковий запис.',
    button: 'Заблокувати',
  },
  'reset-2fa': {
    title: 'Скинути код з телефону для «{name}»?',
    text: 'Сеанси завершаться. Під час наступного входу людина знову налаштує застосунок кодів — зробіть це, якщо телефон загублено, а резервних кодів немає.',
    button: 'Скинути код',
  },
  'reset-password': {
    title: 'Видати новий тимчасовий пароль для «{name}»?',
    text: 'Поточний пароль перестане діяти, сеанси завершаться. Новий пароль покажеться тут один раз — передайте його особисто.',
    button: 'Видати пароль',
  },
};

const EMPTY_FORM: AdminUserForm = { email: '', fullName: '', role: 'HR', legalEntityId: '' };

/**
 * «Користувачі» of the main administrator (as in «Військовий облік»): every account of the module — the search and
 * the filters, a new account with a temporary password shown once, the role and the company, blocking, the lock of
 * the sign-in, the code from the phone, a new temporary password. Each action is in the journal.
 */
@Component({
  selector: 'app-admin-users',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiAlertComponent,
    UiButtonComponent,
    UiIconComponent,
    UiMenuComponent,
    UiPageLoaderComponent,
    UiSelectComponent,
    UiTableComponent,
  ],
  templateUrl: './admin-users.component.html',
})
export class AdminUsersComponent {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(UiToastService);
  protected readonly scope = inject(CompanyScopeService);

  /** ?company= — «Користувачі компанії» from «Компанії». */
  readonly company = input<string>();

  protected readonly cols = USER_COLUMNS;
  protected readonly tones = BADGE_TONES;
  protected readonly roleItems = ADMIN_ROLE_ITEMS;
  /** The filters: nothing chosen (the placeholder «Усі …») — no filter; cleared by «×». */
  protected readonly statusItems: SelectOption[] = USER_STATUS_ITEMS;
  protected readonly roleFilterItems: SelectOption[] = ADMIN_ROLE_ITEMS.map(({ value, label }) => ({
    value,
    label,
  }));
  protected readonly roleLabel = roleLabel;
  protected readonly badges = userBadges;
  protected readonly dateTime = kyivDateTime;
  protected readonly limit = ADMIN_USERS_PAGE;

  protected readonly query = linkedSignal<AdminUsersQuery>(() => ({
    search: '',
    status: '',
    companyId: this.company() ?? '',
    role: '',
    offset: 0,
  }));
  protected readonly searchText = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly users = resource({
    params: () => this.query(),
    loader: ({ params }) => this.api.users(params),
  });
  /** The first opening: the loader of the page; a new filter or page — the skeleton rows of the table. */
  protected readonly loading = delayedBusy(
    computed(() => this.users.isLoading() && !this.users.hasValue()),
  );
  protected readonly page = computed(() => loaded(this.users));
  protected readonly rows = computed(() => this.page()?.rows ?? []);
  protected readonly pageLabel = computed(() => {
    const p = this.page();
    return p ? pageText(p.offset, p.rows.length, p.total) : '';
  });
  protected readonly hasPrev = computed(() => this.query().offset > 0);
  protected readonly hasNext = computed(() => {
    const p = this.page();
    return !!p && p.offset + p.rows.length < p.total;
  });
  protected readonly filtered = computed(() => {
    const q = this.query();
    return !!(q.search || q.status || q.companyId || q.role);
  });

  // ── a new account ─────────────────────────────────────────────────────────────────────────────────────────────
  protected readonly creating = signal(false);
  protected readonly form = signal<AdminUserForm>({ ...EMPTY_FORM });
  protected readonly formErrors = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly saving = signal(false);
  /** The temporary password just issued — shown once, here. */
  protected readonly issued = signal<(IssuedPassword & { reason: 'new' | 'reset' }) | null>(null);
  protected readonly copied = signal(false);

  // ── a change of one account ───────────────────────────────────────────────────────────────────────────────────
  protected readonly editing = signal<AdminUserRow | null>(null);
  protected readonly editForm = signal({ fullName: '', role: '', legalEntityId: '' });
  protected readonly editError = signal('');

  /** The action that waits for the confirmation on the page, and the one running. */
  protected readonly pending = signal<{ user: AdminUserRow; action: PendingAction } | null>(null);
  protected readonly confirmText = computed(() => {
    const p = this.pending();
    if (!p) return null;
    const c = CONFIRM[p.action];
    return { ...c, title: c.title.replace('{name}', p.user.fullName) };
  });
  protected readonly running = signal(false);
  protected readonly actionError = signal('');

  constructor() {
    void this.scope.load();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  protected typeSearch(value: string) {
    this.searchText.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.patch({ search: value.trim() }), 300);
  }

  protected setStatus(value: string) {
    this.patch({ status: value as AdminUserStatus | '' });
  }

  protected setCompany(value: string) {
    this.patch({ companyId: value });
  }

  protected setRole(value: string) {
    this.patch({ role: value });
  }

  /** A new filter starts from the first page. */
  private patch(change: Partial<AdminUsersQuery>) {
    this.query.update((q) => ({ ...q, ...change, offset: 0 }));
  }

  protected resetFilters() {
    this.searchText.set('');
    this.query.set({ search: '', status: '', companyId: '', role: '', offset: 0 });
  }

  protected go(step: 1 | -1) {
    this.query.update((q) => ({ ...q, offset: Math.max(0, q.offset + step * this.limit) }));
  }

  protected actions(u: AdminUserRow): MenuAction[] {
    const out: MenuAction[] = [{ label: 'Змінити', icon: 'edit', run: () => this.edit(u) }];
    const guarded = u.self || u.protected;
    const why = u.self ? 'Це ваш обліковий запис' : 'Обліковий запис з ADMIN_EMAIL захищено';
    if (u.lockedUntil) {
      out.push({ label: 'Зняти блокування входу', icon: 'key', run: () => this.run(u, 'unlock') });
    }
    out.push({
      label: 'Новий тимчасовий пароль',
      icon: 'key',
      disabled: guarded,
      hint: guarded ? why : 'Покажеться тут один раз',
      run: () => this.ask(u, 'reset-password'),
    });
    if (u.mfaEnabled) {
      out.push({
        label: 'Скинути код з телефону',
        icon: 'shield',
        disabled: guarded,
        hint: guarded ? why : 'Наступний вхід — нове налаштування',
        run: () => this.ask(u, 'reset-2fa'),
      });
    }
    if (u.isActive) {
      out.push({
        label: 'Заблокувати',
        icon: 'lock',
        danger: true,
        disabled: guarded,
        hint: guarded ? why : undefined,
        run: () => this.ask(u, 'block'),
      });
    } else {
      out.push({ label: 'Розблокувати', icon: 'check', run: () => this.run(u, 'unblock') });
    }
    return out;
  }

  private ask(user: AdminUserRow, action: PendingAction) {
    this.actionError.set('');
    this.editing.set(null);
    this.pending.set({ user, action });
  }

  protected async confirm() {
    const p = this.pending();
    if (!p || this.running()) return;
    if (p.action === 'reset-password') {
      await this.guard(async () => {
        const issued = await this.api.resetPassword(p.user.id);
        this.replace(issued.user);
        this.copied.set(false);
        this.issued.set({ ...issued, reason: 'reset' });
      });
    } else {
      await this.run(p.user, p.action);
    }
  }

  /** An action on the account; the row takes the answer. */
  protected async run(user: AdminUserRow, action: 'block' | 'unblock' | 'unlock' | 'reset-2fa') {
    const done: Record<typeof action, string> = {
      block: 'Обліковий запис заблоковано.',
      unblock: 'Обліковий запис розблоковано.',
      unlock: 'Блокування входу знято.',
      'reset-2fa': 'Код з телефону скинуто — під час входу його налаштують знову.',
    };
    await this.guard(async () => {
      this.replace(await this.api.act(user.id, action));
      this.toast.success(done[action]);
    });
  }

  private async guard(work: () => Promise<void>) {
    this.running.set(true);
    this.actionError.set('');
    try {
      await work();
      this.pending.set(null);
    } catch (err) {
      this.actionError.set(apiMessage(err, 'Не вдалося виконати дію'));
    } finally {
      this.running.set(false);
    }
  }

  private replace(row: AdminUserRow) {
    this.users.update((p) =>
      p ? { ...p, rows: p.rows.map((r) => (r.id === row.id ? row : r)) } : p,
    );
  }

  // ── the forms ─────────────────────────────────────────────────────────────────────────────────────────────────
  protected openCreate() {
    this.pending.set(null);
    this.editing.set(null);
    this.formErrors.set({});
    this.formError.set('');
    this.form.set({
      ...EMPTY_FORM,
      legalEntityId: this.query().companyId || this.scope.selected() || '',
    });
    this.creating.set(true);
  }

  protected setForm(key: keyof AdminUserForm, value: string) {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected async create(event: Event) {
    event.preventDefault();
    if (this.saving()) return;
    const f = this.form();
    const errors: Record<string, string> = {};
    if (f.fullName.trim().length < 3) errors['fullName'] = 'Вкажіть прізвище та ім’я';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()))
      errors['email'] = 'Вкажіть email у форматі name@company.ua';
    if (f.role !== ADMIN_ROLE && !f.legalEntityId) errors['legalEntityId'] = 'Оберіть компанію';
    this.formErrors.set(errors);
    this.formError.set('');
    if (Object.keys(errors).length) return;
    this.saving.set(true);
    try {
      const issued = await this.api.createUser(f);
      this.copied.set(false);
      this.issued.set({ ...issued, reason: 'new' });
      this.creating.set(false);
      this.users.reload();
    } catch (err) {
      this.formErrors.set(fieldErrorsOf(err));
      this.formError.set(apiMessage(err, 'Не вдалося створити обліковий запис'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async copyPassword() {
    const issued = this.issued();
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.temporaryPassword);
      this.copied.set(true);
    } catch {
      this.toast.warning('Не вдалося скопіювати — виділіть пароль і скопіюйте вручну.');
    }
  }

  protected edit(u: AdminUserRow) {
    this.pending.set(null);
    this.creating.set(false);
    this.editError.set('');
    this.editForm.set({ fullName: u.fullName, role: u.role, legalEntityId: u.company?.id ?? '' });
    this.editing.set(u);
  }

  protected setEdit(key: 'fullName' | 'role' | 'legalEntityId', value: string) {
    this.editForm.update((f) => ({ ...f, [key]: value }));
  }

  protected async saveEdit(event: Event) {
    event.preventDefault();
    const u = this.editing();
    if (!u || this.running()) return;
    const f = this.editForm();
    const change: { fullName?: string; role?: string; legalEntityId?: string | null } = {};
    if (f.fullName.trim() !== u.fullName) change.fullName = f.fullName.trim();
    if (f.role !== u.role) change.role = f.role;
    const company = f.role === ADMIN_ROLE ? null : f.legalEntityId || null;
    if (company !== (u.company?.id ?? null)) change.legalEntityId = company;
    if (!Object.keys(change).length) {
      this.editing.set(null);
      return;
    }
    this.running.set(true);
    this.editError.set('');
    try {
      this.replace(await this.api.updateUser(u.id, change));
      this.editing.set(null);
      this.toast.success('Зміни збережено.');
    } catch (err) {
      this.editError.set(apiMessage(err, 'Не вдалося зберегти'));
    } finally {
      this.running.set(false);
    }
  }
}
