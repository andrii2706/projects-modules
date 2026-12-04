import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, Injector, PLATFORM_ID, signal } from '@angular/core';
import type { SelectOption } from '@mr/ui';
import { COMPANY_SCOPE_STORAGE } from '../constants/admin.constants';
import type { AdminCompanyRow } from '../interfaces/admin.interface';
import type { ProjectListItem } from '../interfaces/project.interface';
import { companyForRequest, isMainAdmin } from '../utils/admin.utils';
import { AdminApiService } from './admin-api.service';
import { CompanyHeaderService } from './company-header.service';
import { SessionService } from './session.service';

/**
 * The main administrator has no company (as in «Військовий облік»): the lists hold every company, a page of one
 * company (its dashboard, its people) asks him which one — the choice is kept for the tab and named in the requests
 * (the header X-Company-Id, added by the interceptor). A request about a project names the company of that project.
 * For the people of a company none of this exists: their company is their session.
 */
@Injectable({ providedIn: 'root' })
export class CompanyScopeService {
  private readonly session = inject(SessionService);
  /** The API of the main administrator — asked only for him (the pages of the others never need it). */
  private readonly injector = inject(Injector);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly _selected = signal<string | null>(this.stored());
  private readonly _companies = signal<AdminCompanyRow[] | null>(null);
  /** The key of a project → the companies that have a project with it (several companies may use one key). */
  private readonly keys = new Map<string, Set<string>>();
  private pending: Promise<void> | null = null;

  constructor() {
    // the interceptor names the company of each request by these rules
    inject(CompanyHeaderService).use((url) => this.companyFor(url));
  }

  /** The main administrator signed in here: the pages show the choice of the company. */
  readonly active = computed(() => isMainAdmin(this.session.user()));
  readonly selected = computed(() => (this.active() ? this._selected() : null));
  /** A page of one company opened by the main administrator who has not chosen one yet. */
  readonly missing = computed(() => this.active() && !this._selected());
  readonly companies = computed(() => this._companies() ?? []);
  readonly loaded = computed(() => this._companies() !== null);
  readonly options = computed<SelectOption<string>[]>(() =>
    this.companies().map((c) => ({ value: c.id, label: c.name, hint: c.edrpou })),
  );
  readonly selectedName = computed(
    () => this.companies().find((c) => c.id === this.selected())?.name ?? '',
  );
  /** The resources of a page of one company: undefined — wait (no company chosen), never a 409. */
  readonly params = computed(() => (this.missing() ? undefined : { company: this.selected() }));

  /** The companies for the selectors (once per page load; the list of «Компанії» refreshes it). */
  load(force = false): Promise<void> {
    if (!this.active()) return Promise.resolve();
    if (force) this.pending = null;
    this.pending ??= this.injector
      .get(AdminApiService)
      .companies()
      .then((list) => this.set(list))
      .catch(() => {
        this.pending = null;
      });
    return this.pending;
  }

  set(list: AdminCompanyRow[]) {
    this._companies.set(list);
    // a company that is gone is not chosen any more
    if (this._selected() && !list.some((c) => c.id === this._selected())) this.select(null);
  }

  select(id: string | null) {
    this._selected.set(id || null);
    if (!this.browser) return;
    try {
      if (id) sessionStorage.setItem(COMPANY_SCOPE_STORAGE, id);
      else sessionStorage.removeItem(COMPANY_SCOPE_STORAGE);
    } catch {
      // storage may be off: the choice lives until the page reloads
    }
  }

  /** The projects a list showed: their keys tell which company a request about a project names. */
  remember(list: readonly ProjectListItem[]) {
    for (const p of list) {
      if (!p.company) continue;
      const owners = this.keys.get(p.key) ?? new Set<string>();
      owners.add(p.company.id);
      this.keys.set(p.key, owners);
    }
  }

  /** The company a request names (the interceptor asks); null — none (every company / not the main admin). */
  companyFor(url: string): string | null {
    if (!this.active()) return null;
    return companyForRequest(url, this._selected(), (key) => [...(this.keys.get(key) ?? [])]);
  }

  /** The company of a project by its key, when only one company has it. */
  companyOfKey(key: string): string | null {
    const owners = [...(this.keys.get(key.trim().toUpperCase()) ?? [])];
    return owners.length === 1 ? owners[0]! : this.selected();
  }

  private stored(): string | null {
    if (!this.browser) return null;
    try {
      return sessionStorage.getItem(COMPANY_SCOPE_STORAGE);
    } catch {
      return null;
    }
  }
}
