import { type CanActivate, type ExecutionContext, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { jwtVerify } from 'jose';
import { ticketKeys } from '../auth/utils/sso.utils.js';
import { loadEnv } from '../config/env.js';
import {
  acceptServiceToken,
  SESSION_ALGORITHM,
  type ServiceScope,
  type ServiceTokenClaims,
} from '../platform/contracts/session.js';
import { INTEGRATION_MODULE, SERVICE_SCOPE } from './integration.constants.js';

/**
 * A request of the portal itself (not of a person): «Authorization: Bearer <service token>» — a JWT ES256 with the
 * pinned ticket key of the portal (the same keys as its SSO tickets: PORTAL_TICKET_JWKS), for this module, with the
 * scope of the route, living not longer than a minute. The routes are @Public() for the session guard; this guard
 * is their only check.
 */
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  private readonly logger = new Logger(ServiceTokenGuard.name);
  private readonly env = loadEnv();

  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.getAllAndOverride<ServiceScope | undefined>(SERVICE_SCOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request>();
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    // one answer for every refusal: nothing to learn about the keys or the claims from outside
    const refuse = (why: string) => {
      this.logger.warn(`Portal service request refused: ${why}`);
      return new UnauthorizedException('Потрібен службовий токен порталу');
    };
    if (!scope) throw refuse('route without a scope');
    if (!token) throw refuse('no token');
    if (!this.env.portalSso) throw refuse('no key of the portal (PORTAL_TICKET_JWKS)');
    let claims: Partial<ServiceTokenClaims>;
    try {
      const { payload } = await jwtVerify(token, ticketKeys(this.env), { algorithms: [SESSION_ALGORITHM] });
      claims = payload as Partial<ServiceTokenClaims>;
    } catch (err) {
      throw refuse((err as Error).message);
    }
    if (!acceptServiceToken(claims, INTEGRATION_MODULE, scope)) throw refuse('wrong token (type, module, scope, term)');
    return true;
  }
}
