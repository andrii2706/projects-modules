import {
  type CanActivate,
  ConflictException,
  type ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import type { Response } from 'express';
import { Repository } from 'typeorm';
import { ALLOW_PENDING_TERMS, PUBLIC_ROUTE } from '../common/decorators/auth.decorators.js';
import type { ProjectsRequest } from '../shared/interfaces/auth.interface.js';
import {
  GATE_MESSAGES,
  GATE_OPEN_PATHS,
  PLAN_REQUIRED,
  SUBSCRIPTION_EXPIRED,
  VENDOR_PATH,
} from '../billing/billing.constants.js';
import { BillingGateService } from '../billing/billing-gate.service.js';
import { OfferGateService } from '../billing/offer-gate.service.js';
import { TERMS_REQUIRED, TERMS_REQUIRED_MESSAGE } from '../billing/terms.constants.js';
import { isUnder, pathOf } from '../billing/utils/billing.utils.js';
import { ADMIN_OPEN_PATHS, ADMIN_ROLE, READ_METHODS, SESSION_REFRESH_MINUTES } from './auth.constants.js';
import { Account } from './entities/account.entity.js';
import { SessionService } from './session.service.js';
import { sessionHolds } from './utils/session.utils.js';

/**
 * Every route needs the session of this module, except the @Public ones. The account must still be active and
 * tied to the same legal entity as at the sign-in; the cookie is renewed while the user works. A support access of
 * the main administrator: his account of this module, the company of the access, reading only — except his
 * «Оплати модуля». Until the head of the company signs the public offer with KEP its people open only the offer
 * (and their session). A company that pays this module itself and has not paid opens only the page «Оплата».
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly billing: BillingGateService,
    private readonly offers: OfferGateService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, targets)) return true;
    const req = ctx.switchToHttp().getRequest<ProjectsRequest>();
    const claims = await this.sessions.verify(req.cookies?.[this.sessions.cookieName] as string | undefined);
    const account = claims ? await this.accounts.findOneBy({ id: claims.sub }) : null;
    const support = claims?.sup ?? null;
    const valid = sessionHolds(claims, account);
    if (!valid || !claims || !account) {
      throw new UnauthorizedException('Сеанс завершено — увійдіть знову');
    }
    const path = pathOf(req.originalUrl ?? req.url);
    const vendorWrite = account.role === ADMIN_ROLE && path.startsWith(VENDOR_PATH);
    if (support && !READ_METHODS.includes(req.method) && !vendorWrite) {
      throw new ForbiddenException('Сервісний доступ — лише перегляд');
    }
    // the main administrator works in a company he chose; with no company in the module yet — only his own pages
    if (account.role === ADMIN_ROLE && !claims.ent && !isUnder(path, ADMIN_OPEN_PATHS)) {
      throw new ConflictException('У модулі ще немає жодної компанії');
    }
    // the offer before anything else of the company: its head signs it with KEP (the main administrator never)
    if (
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_TERMS, targets) &&
      !(await this.offers.accepted({ role: account.role, legalEntityId: claims.ent }))
    ) {
      throw new ForbiddenException({ code: TERMS_REQUIRED, message: TERMS_REQUIRED_MESSAGE });
    }
    if (account.role !== ADMIN_ROLE && !isUnder(path, GATE_OPEN_PATHS)) {
      const gate = await this.billing.gate(claims.ent);
      if (gate !== 'OK') {
        throw new HttpException(
          {
            code: gate === 'PLAN_REQUIRED' ? PLAN_REQUIRED : SUBSCRIPTION_EXPIRED,
            message: GATE_MESSAGES[gate],
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
    }
    req.user = {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      role: account.role,
      legalEntityId: claims.ent,
      support,
    };
    if (claims.iat && Date.now() / 1000 - claims.iat > SESSION_REFRESH_MINUTES * 60) {
      const subject = {
        id: account.id,
        role: account.role,
        legalEntityId: claims.ent,
        sessionVersion: account.sessionVersion,
      };
      await this.sessions.issue(
        ctx.switchToHttp().getResponse<Response>(),
        subject,
        claims.sst,
        claims.via,
        support,
        claims.lim ?? null,
      );
      await this.accounts.update(account.id, { lastSeenAt: new Date() });
    }
    return true;
  }
}
