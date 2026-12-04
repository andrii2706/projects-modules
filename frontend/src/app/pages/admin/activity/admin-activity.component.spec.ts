import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { SessionService } from '../../../shared/services/session.service';
import { AdminActivityComponent } from './admin-activity.component';

describe('AdminActivityComponent', () => {
  it('the entries in words, the company filter asks again', async () => {
    const api = {
      companies: vi.fn(async () => []),
      activity: vi.fn(async () => [
        {
          id: 'l1',
          at: '2026-12-04T10:00:00.000Z',
          company: { id: 'c1', name: 'ТОВ «Альфа Умовна»' },
          actor: { id: 'a', fullName: 'Головний адміністратор', email: 'chief@example.com' },
          action: 'ADMIN_USER_RESET_2FA',
          entity: 'account',
          entityId: 'u1',
          fields: ['mfa'],
        },
      ]),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminApiService, useValue: api },
        { provide: SessionService, useValue: { user: signal({ id: 'a', role: 'ADMIN' }) } },
      ],
    });
    const fixture = TestBed.createComponent(AdminActivityComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('tbody')!.textContent).toContain('Скинуто код з телефону');
    expect(el.querySelector('tbody')!.textContent).toContain('обліковий запис');
    expect(api.activity).toHaveBeenCalledWith(null, 100);
    (fixture.componentInstance as unknown as { company: { set: (v: string) => void } }).company.set(
      'c1',
    );
    await fixture.whenStable();
    expect(api.activity).toHaveBeenLastCalledWith('c1', 100);
  });
});
