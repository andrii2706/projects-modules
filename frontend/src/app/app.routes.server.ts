import { RenderMode, type ServerRoute } from '@angular/ssr';

/** Every page is rendered per request: behind the sign-in, with the personal data of one company. */
export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Server }];
