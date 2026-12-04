import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  LoginChallenge,
  SessionUser,
  TwoFactorEnabled,
  TwoFactorSetup,
} from '../../../platform/contracts/session';
import { AUTH_API } from '../constants/projects.constants';
import type {
  AdminCompany,
  AuthOptions,
  InvitationInfo,
  SignupAnswer,
  SignupForm,
} from '../interfaces/auth.interface';

/**
 * The own sign-in of this module (it is sold on its own, without the portal): the password and the code from the
 * phone checked by the API of this module, the sign-up of a company, a new password and an invitation by a link.
 */
@Injectable({ providedIn: 'root' })
export class ModuleAuthService {
  private readonly http = inject(HttpClient);

  private post<T>(url: string, body: object): Promise<T> {
    return firstValueFrom(this.http.post<T>(url, body));
  }

  options(): Promise<AuthOptions> {
    return firstValueFrom(this.http.get<AuthOptions>(AUTH_API.options));
  }

  login(email: string, password: string): Promise<SessionUser | LoginChallenge> {
    return this.post(AUTH_API.login, { email: email.trim(), password });
  }

  loginCode(ticket: string, code: string): Promise<SessionUser> {
    return this.post(AUTH_API.loginCode, { ticket, code });
  }

  loginSetup(ticket: string): Promise<TwoFactorSetup> {
    return this.post(AUTH_API.loginSetup, { ticket });
  }

  loginEnable(ticket: string, code: string): Promise<TwoFactorEnabled> {
    return this.post(AUTH_API.loginEnable, { ticket, code });
  }

  changePassword(currentPassword: string, newPassword: string): Promise<SessionUser> {
    return this.post(AUTH_API.changePassword, { currentPassword, newPassword });
  }

  signup(form: SignupForm): Promise<SignupAnswer> {
    return this.post(AUTH_API.signup, {
      ...form,
      companyName: form.companyName.trim(),
      edrpou: form.edrpou.trim(),
      fullName: form.fullName.trim(),
      email: form.email.trim(),
    });
  }

  confirmSignup(token: string): Promise<{ email: string }> {
    return this.post(AUTH_API.signupConfirm, { token });
  }

  forgot(email: string): Promise<{ message: string }> {
    return this.post(AUTH_API.forgot, { email: email.trim() });
  }

  reset(token: string, password: string): Promise<{ email: string }> {
    return this.post(AUTH_API.reset, { token, password });
  }

  invitation(token: string): Promise<InvitationInfo> {
    return this.post(AUTH_API.invitation, { token });
  }

  acceptInvitation(token: string, fullName: string, password: string): Promise<{ email: string }> {
    return this.post(AUTH_API.acceptInvitation, { token, fullName: fullName.trim(), password });
  }

  /** The main administrator signed in here: every company of the module… */
  companies(): Promise<AdminCompany[]> {
    return firstValueFrom(this.http.get<AdminCompany[]>(AUTH_API.companies));
  }

  /** …and a move to one of them (a new session). */
  switchCompany(legalEntityId: string): Promise<SessionUser> {
    return this.post(AUTH_API.company, { legalEntityId });
  }
}
