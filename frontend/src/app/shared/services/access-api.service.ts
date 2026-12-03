import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AccessAccount,
  AccessInvitation,
  AccessView,
  CompanyRole,
  InviteForm,
} from '../interfaces/access.interface';

/** «Доступ»: the people of the company in this module — invitations, roles, switching off. */
@Injectable({ providedIn: 'root' })
export class AccessApiService {
  private readonly http = inject(HttpClient);

  list(): Promise<AccessView> {
    return firstValueFrom(this.http.get<AccessView>('api/access'));
  }

  invite(form: InviteForm): Promise<AccessInvitation> {
    return firstValueFrom(this.http.post<AccessInvitation>('api/access/invitations', form));
  }

  revoke(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`api/access/invitations/${id}`));
  }

  update(id: string, change: { role?: CompanyRole; isActive?: boolean }): Promise<AccessAccount> {
    return firstValueFrom(this.http.patch<AccessAccount>(`api/access/accounts/${id}`, change));
  }
}
