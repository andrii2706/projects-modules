import { Injectable } from '@angular/core';

/**
 * The header a request of the main administrator names a company by. The interceptor (in the first bundle of every
 * page) asks only this small holder; the rules live in CompanyScopeService, which registers them once it exists.
 */
@Injectable({ providedIn: 'root' })
export class CompanyHeaderService {
  private resolver: ((url: string) => string | null) | null = null;

  use(resolver: (url: string) => string | null) {
    this.resolver = resolver;
  }

  companyFor(url: string): string | null {
    return this.resolver?.(url) ?? null;
  }
}
