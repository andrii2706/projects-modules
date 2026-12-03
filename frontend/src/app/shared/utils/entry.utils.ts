import { uiIdlePortalUrl } from '@mr/ui';
import type { EntryVia } from '../interfaces/auth.interface';

/**
 * The block of the applications (the portal and the other modules of the account) — only for the one who came in
 * from the portal. Whoever signed in on the page of this module (it is sold on its own as well) sees this module
 * only: no portal, no other modules.
 */
export function showsAppSwitcher(via: EntryVia | null | undefined): boolean {
  return via === 'portal';
}

/**
 * Where 10 minutes without activity lead. Came in through the sign-in page of this module — to that page again
 * (it tells why and, after signing in, opens `path`); otherwise — back to the portal, which does the same.
 */
export function idleExit(
  via: EntryVia | null | undefined,
  app: string,
  moduleLogin: string,
  path: string,
): string {
  if (via !== 'login') return uiIdlePortalUrl(app, path);
  const params = new URLSearchParams({ idle: '1' });
  if (path.startsWith('/') && !path.startsWith('//')) params.set('next', path);
  return `${moduleLogin}?${params.toString()}`;
}
