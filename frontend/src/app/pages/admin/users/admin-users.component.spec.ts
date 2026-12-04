import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AdminUserRow } from '../../../shared/interfaces/admin.interface';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { SessionService } from '../../../shared/services/session.service';
import { AdminUsersComponent } from './admin-users.component';

const row = (over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'u1',
  email: 'olena@example.com',
  fullName: 'Олена Умовна',
  role: 'HR',
  company: { id: 'c1', name: 'ТОВ «Альфа Умовна»' },
  isActive: true,
  lockedUntil: null,
  mfaEnabled: true,
  mustChangePassword: false,
  temporaryPasswordExpiresAt: null,
  lastSignInAt: '2026-12-03T10:00:00.000Z',
  createdAt: '2026-11-01T10:00:00.000Z',
  protected: false,
  self: false,
  ...over,
});

type Cmp = {
  actions: (u: AdminUserRow) => { label: string; disabled?: boolean; run?: () => unknown }[];
  openCreate: () => void;
};

describe('AdminUsersComponent', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function setup() {
    api = {
      companies: vi.fn(async () => [{ id: 'c1', name: 'ТОВ «Альфа Умовна»', edrpou: '40000101' }]),
      users: vi.fn(async () => ({
        rows: [
          row(),
          row({
            id: 'me',
            fullName: 'Головний Адміністратор',
            role: 'ADMIN',
            company: null,
            self: true,
          }),
        ],
        total: 30,
        limit: 25,
        offset: 0,
      })),
      act: vi.fn(async (id: string) => row({ id, mfaEnabled: false })),
      createUser: vi.fn(async () => ({
        user: row({
          id: 'n1',
          fullName: 'Нова Особа',
          email: 'new@example.com',
          mustChangePassword: true,
        }),
        temporaryPassword: 'Kp7mWq2xRt9vZa',
        expiresAt: '2026-12-07T10:00:00.000Z',
      })),
      resetPassword: vi.fn(),
      updateUser: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminApiService, useValue: api },
        { provide: SessionService, useValue: { user: signal({ id: 'me', role: 'ADMIN' }) } },
      ],
    });
    const fixture = TestBed.createComponent(AdminUsersComponent);
    await fixture.whenStable();
    return {
      fixture,
      el: fixture.nativeElement as HTMLElement,
      cmp: fixture.componentInstance as unknown as Cmp,
    };
  }

  afterEach(() => vi.restoreAllMocks());

  it('the accounts, their states and the pages', async () => {
    const { el, fixture } = await setup();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el.textContent).toContain('1–2 з 30');
    expect(el.textContent).toContain('усі компанії');
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Далі')!.click();
    await fixture.whenStable();
    expect(api['users']).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 25 }));
  });

  it('never himself: blocking and the resets are disabled', async () => {
    const { cmp } = await setup();
    const own = cmp.actions(row({ self: true }));
    expect(own.find((a) => a.label === 'Заблокувати')?.disabled).toBe(true);
    expect(own.find((a) => a.label === 'Скинути код з телефону')?.disabled).toBe(true);
    const other = cmp.actions(row({ isActive: false }));
    expect(other.some((a) => a.label === 'Розблокувати')).toBe(true);
  });

  it('«Скинути код з телефону» asks on the page first, then runs', async () => {
    const { el, fixture, cmp } = await setup();
    cmp.actions(row()).find((a) => a.label === 'Скинути код з телефону')!.run!();
    await fixture.whenStable();
    const dialog = el.querySelector('[role=alertdialog]')!;
    expect(dialog.textContent).toContain('Скинути код з телефону для «Олена Умовна»?');
    expect(api['act']).not.toHaveBeenCalled();
    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Скинути код'))!
      .click();
    await fixture.whenStable();
    expect(api['act']).toHaveBeenCalledWith('u1', 'reset-2fa');
    expect(el.querySelector('[role=alertdialog]')).toBeNull();
  });

  it('a new account shows its temporary password once', async () => {
    const { el, fixture, cmp } = await setup();
    cmp.openCreate();
    await fixture.whenStable();
    const name = el.querySelector<HTMLInputElement>('#new-name')!;
    name.value = 'Нова Особа';
    name.dispatchEvent(new Event('input'));
    const email = el.querySelector<HTMLInputElement>('#new-email')!;
    email.value = 'new@example.com';
    email.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    // no company for a role of a company — the form says so
    expect(el.textContent).toContain('Оберіть компанію');
    expect(api['createUser']).not.toHaveBeenCalled();
    (fixture.componentInstance as unknown as { setForm: (k: string, v: string) => void }).setForm(
      'legalEntityId',
      'c1',
    );
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api['createUser']).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'new@example.com', role: 'HR', legalEntityId: 'c1' }),
    );
    expect(el.querySelector('code')?.textContent?.trim()).toBe('Kp7mWq2xRt9vZa');
  });
});
