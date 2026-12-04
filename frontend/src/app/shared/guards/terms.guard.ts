import { inject } from '@angular/core';
import { Router, type CanActivateChildFn } from '@angular/router';
import { TERMS_PAGE } from '../constants/billing.constants';
import { SessionService } from '../services/session.service';

/**
 * Until the head of the company signs the public offer with KEP, every page of the module leads to «Оферта»
 * (the API answers TERMS_REQUIRED anyway). The main administrator and a company that need not sign pass.
 */
export const termsGuard: CanActivateChildFn = async (_route, state) => {
  const router = inject(Router);
  const user = await inject(SessionService).load();
  if (user?.termsAccepted !== false || state.url.startsWith(TERMS_PAGE)) return true;
  return router.createUrlTree([TERMS_PAGE]);
};
