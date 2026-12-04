import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ProjectsRequest } from '../../shared/interfaces/auth.interface.js';

export const PUBLIC_ROUTE = 'projects:public';
export const ALLOW_PENDING_TERMS = 'projects:allowPendingTerms';

/** No session needed (the entrance from the portal, the session answer, health). */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

/** Open while the head of the company has not signed the offer yet (the session, the offer itself). */
export const AllowPendingTerms = () => SetMetadata(ALLOW_PENDING_TERMS, true);

/** The signed-in account of the request (set by SessionGuard). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<ProjectsRequest>().user,
);
