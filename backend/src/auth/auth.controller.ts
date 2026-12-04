import { Body, Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AllowPendingTerms, CurrentUser, Public } from '../common/decorators/auth.decorators.js';
import { OfferGateService } from '../billing/offer-gate.service.js';
import { loadEnv } from '../config/env.js';
import { acceptAccessUntil, acceptSupportGrant, type SsoTicketClaims } from '../platform/contracts/session.js';
import type { AuthOptions, InvitationInfo, ProjectsUser, SessionView } from '../shared/interfaces/auth.interface.js';
import { DEFAULT_INDUSTRY, isIndustry } from '../projects/industry.constants.js';
import { AccountsService } from './accounts.service.js';
import {
  AcceptInviteDto,
  ChangePasswordDto,
  CodeDto,
  ForgotDto,
  LoginDto,
  ResetDto,
  SignupDto,
  SwitchCompanyDto,
  TicketDto,
  TokenDto,
} from './auth.dto.js';
import { LoginService } from './login.service.js';
import { PublicLimiter } from './public-limiter.service.js';
import { ENTRY_COOKIE, SIGN_IN_PAGE } from './auth.constants.js';
import { Account } from './entities/account.entity.js';
import { LegalEntity } from './entities/legal-entity.entity.js';
import { SessionService } from './session.service.js';
import { sessionHolds } from './utils/session.utils.js';
import { TicketLedger } from './ticket-ledger.service.js';
import { nextInModule, ticketKeys, verifyTicket } from './utils/sso.utils.js';

/**
 * The entrance of this module, two ways to the same account:
 *  • from the portal — a click on the tile gives a one-time ticket signed by the portal (/api/auth/sso?ticket=…);
 *    this module checks it with the key pinned in its own settings, once (the used tickets are in the database),
 *    lets in only an account of THIS module and issues its own session. A support access of the main
 *    administrator — read-only, for an hour at most, in the journal of the company with its reason;
 *  • by its own sign-in (the module sold on its own) — the password and the code from the phone, the sign-up of a
 *    company, a new password and an invitation by the links of letters.
 * All of it stays open while the head of the company has not signed the public offer yet.
 */
@Controller('auth')
@AllowPendingTerms()
export class AuthController {
  private readonly log = new Logger('SSO');
  private readonly env = loadEnv();

  constructor(
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly ledger: TicketLedger,
    private readonly login: LoginService,
    private readonly own: AccountsService,
    private readonly limiter: PublicLimiter,
    private readonly offers: OfferGateService,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
  ) {}

  @Public()
  @Get('sso')
  async sso(@Query('ticket') ticket: string | undefined, @Req() req: Request, @Res() res: Response) {
    let claims: SsoTicketClaims;
    if (!this.env.portalSso) return res.redirect(302, `${SIGN_IN_PAGE}?reason=sso`);
    try {
      claims = await verifyTicket(ticket ?? '', ticketKeys(this.env));
      if (!(await this.ledger.take(claims.jti, claims.exp ?? 0))) throw new Error('квиток уже використано');
    } catch (err) {
      this.log.warn(`ticket refused: ${(err as Error).message}`);
      return res.redirect(302, `${SIGN_IN_PAGE}?reason=sso`);
    }
    const support = claims.support ? acceptSupportGrant(claims.support) : null;
    if (claims.support && !support) return res.redirect(302, `${SIGN_IN_PAGE}?reason=support`);
    const admission = await this.access.admit(claims, support);
    if ('refused' in admission) {
      this.log.warn(`entrance refused (${admission.refused}): ${claims.sub}`);
      return res.redirect(302, `${SIGN_IN_PAGE}?reason=${admission.refused}`);
    }
    const { account } = admission;
    // the sign-in page of this module left a mark before it sent the person to the portal for the ticket
    const via = req.cookies?.[ENTRY_COOKIE] === 'login' ? 'login' : 'portal';
    res.clearCookie(ENTRY_COOKIE, { path: '/' });
    // the temporary access of the vendor (a missed payment): the session of this module ends with it
    await this.sessions.issue(res, account, undefined, via, support, acceptAccessUntil(claims.accessUntil));
    if (support) {
      await this.audit.record(account, 'SUPPORT_ACCESS', 'account', account.id, [], req.ip ?? null, support.reason);
    } else {
      await this.audit.record(account, 'SIGN_IN', 'account', account.id, [], req.ip ?? null);
    }
    return res.redirect(302, nextInModule(claims.next));
  }

  /** The session without a 401: { user: null } when not signed in. */
  @Public()
  @Get('session')
  async session(@Req() req: Request): Promise<SessionView> {
    const claims = await this.sessions.verify(req.cookies?.[this.sessions.cookieName] as string | undefined);
    const account = claims ? await this.accounts.findOneBy({ id: claims.sub }) : null;
    const support = claims?.sup ?? null;
    const valid = sessionHolds(claims, account);
    if (!valid || !claims || !account) return { user: null };
    const entity = claims.ent ? await this.entities.findOneBy({ id: claims.ent }) : null;
    return {
      user: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        role: account.role,
        legalEntityId: claims.ent,
        legalEntityName: entity?.name ?? null,
        via: claims.via === 'login' ? 'login' : 'portal',
        support,
        industry: isIndustry(entity?.industry) ? entity.industry : DEFAULT_INDUSTRY,
        industryChosen: isIndustry(entity?.industry),
        termsAccepted: await this.offers.accepted({ role: account.role, legalEntityId: claims.ent }),
      },
    };
  }

  // ── the own sign-in ────────────────────────────────────────────────────────────────────────────────────────────
  /** What the sign-in page offers: the entrance from the portal, the sign-up of a company. */
  @Public()
  @Get('options')
  options(): AuthOptions {
    return { portal: this.env.portalSso, signup: this.env.signupOpen };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  signIn(@Body() dto: LoginDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'login');
    return this.login.login(dto.email, dto.password, req.ip ?? null);
  }

  @Public()
  @Post('login/code')
  @HttpCode(200)
  signInCode(@Body() dto: CodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.limiter.check(req.ip, 'login');
    return this.login.loginCode(dto.ticket, dto.code, res, req.ip ?? null);
  }

  @Public()
  @Post('login/setup')
  @HttpCode(200)
  signInSetup(@Body() dto: TicketDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'login');
    return this.login.loginSetup(dto.ticket);
  }

  @Public()
  @Post('login/enable')
  @HttpCode(200)
  signInEnable(@Body() dto: CodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.limiter.check(req.ip, 'login');
    return this.login.loginEnable(dto.ticket, dto.code, res, req.ip ?? null);
  }

  @Post('change-password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: ProjectsUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.login.changePassword(user, dto.currentPassword, dto.newPassword, res, req.ip ?? null);
  }

  /** The main administrator signed in here: every company of the module, and a move to one of them. */
  @Get('companies')
  companies(@CurrentUser() user: ProjectsUser) {
    return this.login.companies(user);
  }

  @Post('company')
  @HttpCode(200)
  switchCompany(
    @CurrentUser() user: ProjectsUser,
    @Body() dto: SwitchCompanyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.login.switchCompany(user, dto.legalEntityId, res, req.ip ?? null);
  }

  @Public()
  @Post('signup')
  @HttpCode(202)
  signup(@Body() dto: SignupDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'signup');
    return this.own.signup(dto, req.ip ?? null);
  }

  @Public()
  @Post('signup/confirm')
  @HttpCode(200)
  confirmSignup(@Body() dto: TokenDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'link');
    return this.own.confirmSignup(dto.token, req.ip ?? null);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body() dto: ForgotDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'forgot');
    return this.own.forgot(dto.email, req.ip ?? null);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(200)
  reset(@Body() dto: ResetDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'link');
    return this.own.reset(dto.token, dto.password, req.ip ?? null);
  }

  /** Whom an invitation link invites (POST: the token never goes into a URL of the API or its logs). */
  @Public()
  @Post('invitation')
  @HttpCode(200)
  invitation(@Body() dto: TokenDto, @Req() req: Request): Promise<InvitationInfo> {
    this.limiter.check(req.ip, 'link');
    return this.own.invitation(dto.token);
  }

  @Public()
  @Post('invitation/accept')
  @HttpCode(200)
  acceptInvitation(@Body() dto: AcceptInviteDto, @Req() req: Request) {
    this.limiter.check(req.ip, 'link');
    return this.own.acceptInvitation(dto, req.ip ?? null);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    this.sessions.clear(res);
  }
}
