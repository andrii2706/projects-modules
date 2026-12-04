import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { AdminCompanyRow } from '../../../shared/interfaces/admin.interface';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { SessionService } from '../../../shared/services/session.service';
import { CompanyScopeService } from '../../../shared/services/company-scope.service';
import { AdminCompaniesComponent } from './admin-companies.component';

const company = (over: Partial<AdminCompanyRow> = {}): AdminCompanyRow => ({
  id: 'c1',
  name: 'ТОВ «Альфа Умовна»',
  edrpou: '40000101',
  createdAt: '2026-10-01T09:00:00.000Z',
  source: 'self',
  industry: 'audit',
  headName: 'Олена Умовна',
  headPosition: 'Директор',
  address: 'м. Умовне',
  head: { fullName: 'Олена Умовна', email: 'director@example.com' },
  users: 4,
  projects: 3,
  openIssues: 17,
  lastActivityAt: '2026-12-03T10:00:00.000Z',
  payment: 'TRIAL',
  paymentUntil: '2026-12-14',
  offer: 'WAITING',
  ...over,
});

describe('AdminCompaniesComponent', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function setup() {
    api = {
      companies: vi.fn(async () => [
        company(),
        company({ id: 'c2', name: 'ТОВ «Бета Вигадана»', payment: 'UNPAID', offer: 'SIGNED' }),
      ]),
      updateCompany: vi.fn(async (_id: string, form: Partial<AdminCompanyRow>) =>
        company({ ...form }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminApiService, useValue: api },
        { provide: SessionService, useValue: { user: signal({ id: 'a', role: 'ADMIN' }) } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCompaniesComponent);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => vi.restoreAllMocks());

  it('every company with its payment, offer and the compact headers', async () => {
    const { el } = await setup();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('пробний період');
    expect(rows[0]!.textContent).toContain('очікує КЕП');
    expect(rows[1]!.textContent).toContain('не оплачено');
    const head = el.querySelector('th[title^="Стан оплати"]');
    expect(head?.textContent?.trim()).toBe('Оплата');
    expect(el.textContent).toContain('Не оплачено');
  });

  it('the search filters the list', async () => {
    const { el, fixture } = await setup();
    const input = el.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = 'бета';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('«Проєкти компанії» chooses the company of the pages', async () => {
    const { fixture } = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const cmp = fixture.componentInstance as unknown as {
      actions: (c: AdminCompanyRow) => { label: string; run?: () => unknown }[];
    };
    cmp.actions(company()).find((a) => a.label === 'Проєкти компанії')!.run!();
    expect(TestBed.inject(CompanyScopeService).selected()).toBe('c1');
    expect(navigate).toHaveBeenCalledWith('/');
    TestBed.inject(CompanyScopeService).select(null);
  });

  it('the requisites are changed and saved', async () => {
    const { el, fixture } = await setup();
    const cmp = fixture.componentInstance as unknown as { edit: (c: AdminCompanyRow) => void };
    cmp.edit(company());
    await fixture.whenStable();
    const address = el.querySelector<HTMLInputElement>('#req-address')!;
    address.value = 'м. Вигадане, вул. Умовна, 2';
    address.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api['updateCompany']).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ address: 'м. Вигадане, вул. Умовна, 2', industry: 'audit' }),
    );
    expect(el.querySelector('#req-address')).toBeNull();
  });
});
