import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { UiActivityService } from '@mr/ui';
import { MODULE_LOGIN, PORTAL_HOME, PORTAL_LOGOUT } from '../constants/projects.constants';
import { idleExit, showsAppSwitcher } from '../utils/entry.utils';
import type { ProjectsUser, SessionView } from '../interfaces/auth.interface';

/** Who is signed in to this module — asked once per page load, shared by every page. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly activity = inject(UiActivityService);
  private readonly _user = signal<ProjectsUser | null>(null);
  private pending: Promise<ProjectsUser | null> | null = null;

  readonly user = this._user.asReadonly();
  /** Came in from the portal — the portal and the other modules are offered in the menu; otherwise — none. */
  readonly fromPortal = computed(() => showsAppSwitcher(this._user()?.via));

  /** The API said the offer waits for the head's KEP (a new edition): the frame shows only «Оферта». */
  termsPending() {
    this._user.update((u) => (u && u.termsAccepted !== false ? { ...u, termsAccepted: false } : u));
  }

  /** The head signed the offer: the session as the API sees it now. */
  async refresh(): Promise<ProjectsUser | null> {
    this.pending = null;
    return this.load();
  }

  /** The company changed how it works (its words): the same user with the new industry. */
  setIndustry(industry: string) {
    this._user.update((u) => (u ? { ...u, industry, industryChosen: true } : u));
  }

  load(): Promise<ProjectsUser | null> {
    this.pending ??= firstValueFrom(this.http.get<SessionView>('api/auth/session'))
      .then(({ user }) => {
        this._user.set(user);
        return user;
      })
      .catch(() => null);
    return this.pending;
  }

  /**
   * «Вийти». Came from the portal — the session of this module ends and the person is back in the portal (still
   * signed in there). Came through the sign-in page of this module — the session of the portal ends too (it was
   * opened by that page) and the sign-in page of the module shows again.
   */
  async logout() {
    const via = this._user()?.via;
    await firstValueFrom(this.http.post('api/auth/logout', {})).catch(() => undefined);
    if (via !== 'login') {
      this._user.set(null);
      this.pending = null;
      this.activity.leave('Портал', 'portal');
      window.location.assign(PORTAL_HOME);
      return;
    }
    await firstValueFrom(this.http.post(PORTAL_LOGOUT, {})).catch(() => undefined);
    this._user.set(null);
    this.pending = null;
    window.location.assign(MODULE_LOGIN);
  }

  /**
   * 10 minutes without activity: the session of this module ends. Came from the portal — back to the portal (not
   * to the sign-in of the module); through the sign-in page of this module — to that page. Either tells why and,
   * after a new sign-in, brings the person back to this very page.
   */
  async idleLogout() {
    const via = this._user()?.via;
    await firstValueFrom(this.http.post('api/auth/logout', {})).catch(() => undefined);
    this._user.set(null);
    this.pending = null;
    window.location.replace(
      idleExit(via, 'projects', MODULE_LOGIN, window.location.pathname + window.location.search),
    );
  }
}
