import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { SessionService } from '../services/session.service';

/**
 * A page of this module needs its session. None (expired, signed out): the sign-in page of this module, which comes
 * back to the same page — its own password, or «Увійти через портал» where the portal is there.
 */
export const sessionGuard: CanActivateFn = async (_route, state) => {
  // inject() only before the first await
  const router = inject(Router);
  const user = await inject(SessionService).load();
  if (user) return true;
  return router.createUrlTree(['/login'], { queryParams: { next: `/projects${state.url}` } });
};
