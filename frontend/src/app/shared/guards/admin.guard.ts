import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { SessionService } from '../services/session.service';
import { isMainAdmin } from '../utils/admin.utils';

/** The pages of the main administrator: he signed in here (a support access from the portal only looks at a company). */
export const adminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(SessionService).load();
  return isMainAdmin(user) ? true : router.createUrlTree(['/']);
};
