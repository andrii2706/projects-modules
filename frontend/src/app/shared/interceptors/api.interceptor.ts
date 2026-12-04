import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { isApiUrl } from '../utils/api-url.utils';
import { SessionService } from '../services/session.service';
import { markModuleEntry, ssoUrl } from '../utils/projects.utils';
import { PAYMENT_CODES, TERMS_PAGE, TERMS_REQUIRED } from '../constants/billing.constants';
import { COMPANY_HEADER } from '../constants/admin.constants';
import { CompanyHeaderService } from '../services/company-header.service';

/**
 * Requests go to `api/…` relative to <base href> (/projects/api/…): same origin, the httpOnly cookie goes along.
 * A 401 of a page request means the session ended — back through the portal to the same page. The calls of the
 * portal (/api/portal/…: the sign-in page) answer 401 for a wrong password — the page shows it itself. A 402 —
 * the company has to choose a plan or pay: the page «Оплата» opens. A 403 TERMS_REQUIRED — a new edition of the
 * public offer waits for the head's KEP: the page «Оферта» opens. The main administrator has no company: a request
 * of a page of one company (or about a project) names the company by the header X-Company-Id.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApiUrl(req.url)) return next(req);
  const browser = isPlatformBrowser(inject(PLATFORM_ID));
  const router = inject(Router);
  const session = inject(SessionService);
  const company = req.headers.has(COMPANY_HEADER)
    ? null
    : inject(CompanyHeaderService).companyFor(req.url);
  if (company) req = req.clone({ setHeaders: { [COMPANY_HEADER]: company } });
  return next(req).pipe(
    catchError((error: unknown) => {
      const authCall = /^\/?api\/(auth|portal)\//.test(req.url);
      if (browser && !authCall && error instanceof HttpErrorResponse && error.status === 401) {
        // the session ended on its own: back through the portal, keeping how the person came in
        if (session.user()?.via === 'login') markModuleEntry();
        window.location.assign(ssoUrl(`/projects${router.url}`));
      }
      if (browser && error instanceof HttpErrorResponse && error.status === 402) {
        const code = (error.error as { code?: string } | null)?.code ?? '';
        if (PAYMENT_CODES.includes(code) && !router.url.startsWith('/billing')) {
          void router.navigateByUrl('/billing');
        }
      }
      if (browser && error instanceof HttpErrorResponse && error.status === 403) {
        const code = (error.error as { code?: string } | null)?.code ?? '';
        if (code === TERMS_REQUIRED && !router.url.startsWith(TERMS_PAGE)) {
          session.termsPending();
          void router.navigateByUrl(TERMS_PAGE);
        }
      }
      return throwError(() => error);
    }),
  );
};
