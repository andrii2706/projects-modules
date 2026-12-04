import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  delayedBusy,
  UiAlertComponent,
  UiButtonComponent,
  UiMenuComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiTableComponent,
  UiToastService,
  type MenuAction,
} from '@mr/ui';
import {
  BADGE_TONES,
  COMPANY_COLUMNS,
  INDUSTRY_ITEMS,
  OFFER_BADGES,
  PAYMENT_BADGES,
  SOURCE_LABELS,
} from '../../../shared/constants/admin.constants';
import type { AdminCompanyForm, AdminCompanyRow } from '../../../shared/interfaces/admin.interface';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { CompanyScopeService } from '../../../shared/services/company-scope.service';
import { kyivDateTime } from '../../../shared/utils/admin.utils';
import { apiMessage, fieldErrorsOf, uaDate } from '../../../shared/utils/projects.utils';
import { loaded } from '../../../shared/utils/resource.utils';

/**
 * «Компанії» of the main administrator (as «Юридичні особи» in «Військовий облік»): every company of the module —
 * its head, people, work, payment and offer; open its projects or its people, change its requisites.
 */
@Component({
  selector: 'app-admin-companies',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiAlertComponent,
    UiButtonComponent,
    UiMenuComponent,
    UiPageLoaderComponent,
    UiSelectComponent,
    UiTableComponent,
  ],
  templateUrl: './admin-companies.component.html',
})
export class AdminCompaniesComponent {
  private readonly api = inject(AdminApiService);
  private readonly scope = inject(CompanyScopeService);
  private readonly router = inject(Router);
  private readonly toast = inject(UiToastService);

  protected readonly cols = COMPANY_COLUMNS;
  protected readonly payments = PAYMENT_BADGES;
  protected readonly offers = OFFER_BADGES;
  protected readonly tones = BADGE_TONES;
  protected readonly sources = SOURCE_LABELS;
  protected readonly industries = INDUSTRY_ITEMS;
  protected readonly uaDate = uaDate;
  protected readonly dateTime = kyivDateTime;

  protected readonly companies = resource({ loader: () => this.api.companies() });
  /** The first opening: the loader of the page; a refresh — the skeleton rows of the table. */
  protected readonly loading = delayedBusy(
    computed(() => this.companies.isLoading() && !this.companies.hasValue()),
  );
  protected readonly search = signal('');
  protected readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    return (loaded(this.companies) ?? []).filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.edrpou.includes(q) ||
        (c.head?.email ?? '').toLowerCase().includes(q),
    );
  });
  protected readonly totals = computed(() => {
    const list = loaded(this.companies) ?? [];
    return {
      companies: list.length,
      users: list.reduce((n, c) => n + c.users, 0),
      projects: list.reduce((n, c) => n + c.projects, 0),
      unpaid: list.filter((c) => c.payment === 'UNPAID').length,
    };
  });

  /** The company whose requisites are being changed, and the form. */
  protected readonly editing = signal<AdminCompanyRow | null>(null);
  protected readonly form = signal<AdminCompanyForm>({
    name: '',
    headName: '',
    headPosition: '',
    address: '',
    industry: '',
  });
  protected readonly saving = signal(false);
  protected readonly formError = signal('');
  protected readonly fieldErrors = signal<Record<string, string>>({});

  constructor() {
    // the selectors of the company on the other pages take the fresh list
    effect(() => {
      const list = loaded(this.companies);
      if (list) this.scope.set(list);
    });
  }

  protected actions(c: AdminCompanyRow): MenuAction[] {
    return [
      { label: 'Проєкти компанії', icon: 'folder', run: () => this.open(c, '/') },
      { label: 'Дашборд компанії', icon: 'dashboard', run: () => this.open(c, '/dashboard') },
      {
        label: 'Користувачі компанії',
        icon: 'users',
        run: () => this.router.navigate(['/admin/users'], { queryParams: { company: c.id } }),
      },
      { label: 'Реквізити', icon: 'edit', run: () => this.edit(c) },
      {
        label: 'Оплата',
        icon: 'table',
        link: '/billing/admin',
        hint: c.payment === 'NOT_REQUIRED' ? 'Платить через портал' : undefined,
      },
    ];
  }

  /** A page of the company: the choice of the company of the pages, then the page. */
  private open(c: AdminCompanyRow, path: string) {
    this.scope.select(c.id);
    void this.router.navigateByUrl(path);
  }

  protected edit(c: AdminCompanyRow) {
    this.formError.set('');
    this.fieldErrors.set({});
    this.form.set({
      name: c.name,
      headName: c.headName,
      headPosition: c.headPosition,
      address: c.address,
      industry: c.industry ?? '',
    });
    this.editing.set(c);
  }

  protected setField(key: keyof AdminCompanyForm, event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected setIndustry(value: string) {
    this.form.update((f) => ({ ...f, industry: value }));
  }

  protected async save(event: Event) {
    event.preventDefault();
    const company = this.editing();
    if (!company || this.saving()) return;
    this.saving.set(true);
    this.formError.set('');
    this.fieldErrors.set({});
    try {
      const { industry, ...rest } = this.form();
      const saved = await this.api.updateCompany(company.id, {
        ...rest,
        ...(industry ? { industry } : {}),
      });
      this.companies.update((list) => list?.map((c) => (c.id === saved.id ? saved : c)));
      this.editing.set(null);
      this.toast.success('Реквізити збережено.');
    } catch (err) {
      this.fieldErrors.set(fieldErrorsOf(err));
      this.formError.set(apiMessage(err, 'Не вдалося зберегти реквізити'));
    } finally {
      this.saving.set(false);
    }
  }
}
