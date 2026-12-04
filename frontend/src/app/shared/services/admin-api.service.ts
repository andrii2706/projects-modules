import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AdminActivityRow,
  AdminCompanyForm,
  AdminCompanyRow,
  AdminUserForm,
  AdminUserRow,
  AdminUsersPage,
  AdminUsersQuery,
  IssuedPassword,
} from '../interfaces/admin.interface';
import { ADMIN_USERS_PAGE } from '../constants/admin.constants';
import { usersParams } from '../utils/admin.utils';

/** The pages of the main administrator: every company, every account, the journal of the module. */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);

  companies(): Promise<AdminCompanyRow[]> {
    return firstValueFrom(this.http.get<AdminCompanyRow[]>('api/admin/companies'));
  }

  updateCompany(id: string, form: Partial<AdminCompanyForm>): Promise<AdminCompanyRow> {
    return firstValueFrom(this.http.patch<AdminCompanyRow>(`api/admin/companies/${id}`, form));
  }

  users(query: AdminUsersQuery, limit = ADMIN_USERS_PAGE): Promise<AdminUsersPage> {
    return firstValueFrom(
      this.http.get<AdminUsersPage>('api/admin/users', { params: usersParams(query, limit) }),
    );
  }

  createUser(form: AdminUserForm): Promise<IssuedPassword> {
    return firstValueFrom(
      this.http.post<IssuedPassword>('api/admin/users', {
        email: form.email.trim(),
        fullName: form.fullName.trim(),
        role: form.role,
        legalEntityId: form.role === 'ADMIN' ? null : form.legalEntityId || null,
      }),
    );
  }

  updateUser(
    id: string,
    change: { fullName?: string; role?: string; legalEntityId?: string | null },
  ): Promise<AdminUserRow> {
    return firstValueFrom(this.http.patch<AdminUserRow>(`api/admin/users/${id}`, change));
  }

  /** block | unblock | unlock | reset-2fa */
  act(id: string, action: 'block' | 'unblock' | 'unlock' | 'reset-2fa'): Promise<AdminUserRow> {
    return firstValueFrom(this.http.post<AdminUserRow>(`api/admin/users/${id}/${action}`, {}));
  }

  resetPassword(id: string): Promise<IssuedPassword> {
    return firstValueFrom(
      this.http.post<IssuedPassword>(`api/admin/users/${id}/reset-password`, {}),
    );
  }

  activity(companyId: string | null, limit: number): Promise<AdminActivityRow[]> {
    const params: Record<string, string> = { limit: String(limit) };
    if (companyId) params['companyId'] = companyId;
    return firstValueFrom(this.http.get<AdminActivityRow[]>('api/admin/activity', { params }));
  }
}
