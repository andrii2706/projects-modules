import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { AccessResponse } from '../../../platform/contracts/apps';
import {
  type LoginChallenge,
  PORTAL_AUTH_PATHS,
  type SessionUser,
  type TwoFactorEnabled,
  type TwoFactorSetup,
} from '../../../platform/contracts/session';

/**
 * The sign-in with the account of the portal, from the page of this module: the portal API checks the password and
 * the code from the phone and keeps the session of the domain; the module then takes a ticket for itself (SSO).
 */
@Injectable({ providedIn: 'root' })
export class PortalAuthService {
  private readonly http = inject(HttpClient);

  login(email: string, password: string): Promise<SessionUser | LoginChallenge> {
    return firstValueFrom(
      this.http.post<SessionUser | LoginChallenge>(PORTAL_AUTH_PATHS.login, {
        email: email.trim(),
        password,
      }),
    );
  }

  loginCode(ticket: string, code: string): Promise<SessionUser> {
    return firstValueFrom(
      this.http.post<SessionUser>(PORTAL_AUTH_PATHS.loginCode, { ticket, code }),
    );
  }

  loginSetup(ticket: string): Promise<TwoFactorSetup> {
    return firstValueFrom(this.http.post<TwoFactorSetup>(PORTAL_AUTH_PATHS.loginSetup, { ticket }));
  }

  loginEnable(ticket: string, code: string): Promise<TwoFactorEnabled> {
    return firstValueFrom(
      this.http.post<TwoFactorEnabled>(PORTAL_AUTH_PATHS.loginEnable, { ticket, code }),
    );
  }

  changePassword(currentPassword: string, newPassword: string): Promise<SessionUser> {
    return firstValueFrom(
      this.http.post<SessionUser>(PORTAL_AUTH_PATHS.changePassword, {
        currentPassword,
        newPassword,
      }),
    );
  }

  /** What the account may open right now — why this module is closed for it. */
  access(): Promise<AccessResponse> {
    return firstValueFrom(this.http.get<AccessResponse>(PORTAL_AUTH_PATHS.access));
  }

  logout(): Promise<unknown> {
    return firstValueFrom(this.http.post(PORTAL_AUTH_PATHS.logout, {})).catch(() => undefined);
  }
}
