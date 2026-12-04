import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { loadEnv } from '../config/env.js';
import { kyivToday } from '../billing/utils/billing.utils.js';
import { MailService } from '../notifications/mail.service.js';
import type { Letter } from '../notifications/utils/letters.utils.js';
import type { InvitationInfo, SignupAnswer } from '../shared/interfaces/auth.interface.js';
import {
  ADMIN_ROLE,
  BCRYPT_ROUNDS,
  RESET_LINK_MINUTES,
  RESET_SENT,
  SIGNUP_LINK_HOURS,
  SIGNUP_ROLE,
  SIGNUP_DONE,
  SIGNUP_SENT,
} from './auth.constants.js';
import type { AcceptInviteDto, SignupDto } from './auth.dto.js';
import { AccessInvitation } from './entities/access-invitation.entity.js';
import { Account } from './entities/account.entity.js';
import { LegalEntity } from './entities/legal-entity.entity.js';
import { PasswordReset } from './entities/password-reset.entity.js';
import { SignupRequest } from './entities/signup-request.entity.js';
import { fieldError, LoginService } from './login.service.js';
import {
  alreadyRegisteredLetter,
  companyTakenLetter,
  resetLetter,
  signupLetter,
} from './utils/account-letters.utils.js';
import { newLinkToken, passwordProblems, tokenHash } from './utils/password.utils.js';

const lower = (email: string) => email.trim().toLowerCase();

/** What makes a company: from the request of the letter, or from the form at once (a stage without mail). */
type CompanySignup = Pick<SignupRequest, 'email' | 'fullName' | 'companyName' | 'edrpou' | 'passwordHash'>;

/**
 * The accounts of the own sign-in: a company registers itself (confirmed by the link of a letter — nothing is created
 * before it), a new password by a link, an invitation of a head accepted by a link (the person sets his password).
 * The public answers never say whether an email or a company is here — that goes only into the letter.
 */
@Injectable()
export class AccountsService {
  private readonly log = new Logger('Accounts');
  private readonly env = loadEnv();

  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    @InjectRepository(SignupRequest) private readonly signups: Repository<SignupRequest>,
    @InjectRepository(PasswordReset) private readonly resets: Repository<PasswordReset>,
    @InjectRepository(AccessInvitation) private readonly invitations: Repository<AccessInvitation>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly login: LoginService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  // ── the sign-up of a company ───────────────────────────────────────────────────────────────────────────────────
  async signup(dto: SignupDto, ip: string | null): Promise<SignupAnswer> {
    if (!this.env.signupOpen) throw new ForbiddenException('Реєстрація нових компаній зараз закрита');
    const problems = passwordProblems(dto.password, dto.email);
    if (problems.length) throw fieldError('password', `Потрібно: ${problems.join(', ')}`);
    const email = lower(dto.email);
    if (!this.env.signupConfirmEmail) return this.signupNow(dto, email, ip);
    if (await this.emailTaken(email)) {
      await this.send(email, alreadyRegisteredLetter(this.link('login'), this.link('forgot')));
    } else if (await this.entities.existsBy({ edrpou: dto.edrpou })) {
      await this.send(email, companyTakenLetter(dto.edrpou));
    } else {
      await this.signups.delete({ expiresAt: LessThan(new Date()) });
      await this.signups.createQueryBuilder().delete().where('lower(email) = :email', { email }).execute();
      const { token, hash } = newLinkToken();
      await this.signups.insert({
        tokenHash: hash,
        email,
        fullName: dto.fullName,
        companyName: dto.companyName,
        edrpou: dto.edrpou,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        ip,
        expiresAt: new Date(Date.now() + SIGNUP_LINK_HOURS * 3_600_000),
      });
      await this.send(email, signupLetter(this.link('signup/confirm', token), SIGNUP_LINK_HOURS));
    }
    return { message: SIGNUP_SENT };
  }

  /** The link of the letter: the company and the account of its head appear now (the sign-in sets up the code). */
  async confirmSignup(token: string, ip: string | null): Promise<{ email: string }> {
    const request = await this.signups.findOneBy({ tokenHash: tokenHash(token), expiresAt: MoreThan(new Date()) });
    if (!request) throw new GoneException('Посилання недійсне або застаріло — зареєструйтеся ще раз');
    const account = await this.createCompany(request, request.id);
    await this.audit.record(account, 'SIGNUP', 'legal_entity', account.legalEntityId, ['name', 'edrpou'], ip);
    return { email: account.email };
  }

  /**
   * A stage without mail (SIGNUP_CONFIRM_EMAIL=false): the company and its head are made at once. Nothing confirms
   * the email here, so a taken email or company is said openly — never in production with real clients.
   */
  private async signupNow(dto: SignupDto, email: string, ip: string | null): Promise<SignupAnswer> {
    const account = await this.createCompany({
      email,
      fullName: dto.fullName,
      companyName: dto.companyName,
      edrpou: dto.edrpou,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
    });
    await this.audit.record(account, 'SIGNUP', 'legal_entity', account.legalEntityId, ['name', 'edrpou'], ip);
    return { message: SIGNUP_DONE, confirmed: true, email: account.email };
  }

  /** The company and the account of its head, in one transaction; the request of the letter (if any) is used up. */
  private createCompany(request: CompanySignup, requestId?: string): Promise<Account> {
    return this.db.transaction(async (m) => {
      // between the letter and the click the email or the company may have appeared here
      const emailTaken = await m
        .getRepository(Account)
        .createQueryBuilder('a')
        .where('lower(a.email) = :email', { email: request.email })
        .getExists();
      if (emailTaken) throw new ConflictException('Цей email уже має обліковий запис — увійдіть');
      if (await m.getRepository(LegalEntity).existsBy({ edrpou: request.edrpou })) {
        throw new ConflictException('Компанія з цим кодом уже зареєстрована — попросіть її керівника запросити вас');
      }
      const entity = await m.getRepository(LegalEntity).save(
        m.getRepository(LegalEntity).create({
          edrpou: request.edrpou,
          name: request.companyName,
          source: 'self',
          // registered here — pays this module itself; the free period starts today
          billingRequired: true,
          billingSince: kyivToday(),
        }),
      );
      const created = await m.getRepository(Account).save(
        m.getRepository(Account).create({
          id: randomUUID(),
          portalUserId: null,
          email: request.email,
          fullName: request.fullName,
          role: SIGNUP_ROLE,
          legalEntityId: entity.id,
          isActive: true,
          passwordHash: request.passwordHash,
          passwordChangedAt: new Date(),
        }),
      );
      if (requestId) await m.getRepository(SignupRequest).delete(requestId);
      return created;
    });
  }

  // ── a new password by a link ───────────────────────────────────────────────────────────────────────────────────
  /**
   * The same answer always; the letter goes only to an active account of a company (also one from the portal) or of
   * the main administrator (ADMIN_EMAIL — his first password is set this way).
   */
  async forgot(email: string, ip: string | null): Promise<{ message: string }> {
    const account = await this.accounts
      .createQueryBuilder('a')
      .where('lower(a.email) = :email', { email: lower(email) })
      .getOne();
    if (account?.isActive && (account.role === ADMIN_ROLE || account.legalEntityId)) {
      await this.resets.delete({ accountId: account.id, usedAt: IsNull() });
      const { token, hash } = newLinkToken();
      await this.resets.insert({
        accountId: account.id,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60_000),
      });
      await this.send(account.email, resetLetter(this.link('reset', token), RESET_LINK_MINUTES));
      await this.audit.record(account, 'PASSWORD_RESET_ASK', 'account', account.id, [], ip);
    }
    return { message: RESET_SENT };
  }

  async reset(token: string, password: string, ip: string | null): Promise<{ email: string }> {
    const reset = await this.resets.findOneBy({
      tokenHash: tokenHash(token),
      usedAt: IsNull(),
      expiresAt: MoreThan(new Date()),
    });
    const account = reset ? await this.login.withSecrets({ id: reset.accountId }) : null;
    if (!reset || !account?.isActive) throw new GoneException('Посилання недійсне або застаріло — попросіть нове');
    try {
      await this.login.setPassword(account, password);
    } catch (err) {
      throw renamed(err, 'password');
    }
    await this.resets.update(reset.id, { usedAt: new Date() });
    await this.audit.record(account, 'PASSWORD_RESET', 'account', account.id, [], ip);
    return { email: account.email };
  }

  // ── an invitation accepted by its link ─────────────────────────────────────────────────────────────────────────
  async invitation(token: string): Promise<InvitationInfo> {
    const invitation = await this.openInvitation(token);
    const entity = invitation.legalEntityId ? await this.entities.findOneBy({ id: invitation.legalEntityId }) : null;
    return { email: invitation.email, company: entity?.name ?? '', role: invitation.role };
  }

  /** The person sets his name and password; the sign-in sets up the code from the phone. */
  async acceptInvitation(dto: AcceptInviteDto, ip: string | null): Promise<{ email: string }> {
    const invitation = await this.openInvitation(dto.token);
    const email = lower(invitation.email);
    if (await this.emailTaken(email)) throw new ConflictException('Цей email уже має обліковий запис — увійдіть');
    const problems = passwordProblems(dto.password, email);
    if (problems.length) throw fieldError('password', `Потрібно: ${problems.join(', ')}`);
    const account = await this.accounts.save(
      this.accounts.create({
        id: randomUUID(),
        portalUserId: null,
        email,
        fullName: dto.fullName,
        role: invitation.role,
        legalEntityId: invitation.legalEntityId,
        isActive: true,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        passwordChangedAt: new Date(),
      }),
    );
    await this.invitations.update(invitation.id, { acceptedAt: new Date() });
    await this.audit.record(account, 'ACCESS_ACCEPT', 'account', account.id, ['role'], ip);
    return { email };
  }

  private async openInvitation(token: string): Promise<AccessInvitation> {
    const invitation = await this.invitations.findOneBy({
      tokenHash: tokenHash(token),
      acceptedAt: IsNull(),
      expiresAt: MoreThan(new Date()),
    });
    // the main administrator is invited only from the command line and enters only from the portal
    if (!invitation || !invitation.legalEntityId) {
      throw new NotFoundException('Запрошення недійсне або застаріло — попросіть керівника надіслати нове');
    }
    return invitation;
  }

  private emailTaken(email: string) {
    return this.accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getExists();
  }

  /** A page of this module for a letter (APP_URL); the token goes in the query. */
  private link(page: string, token?: string) {
    return `${this.env.appUrl}${page}${token ? `?token=${token}` : ''}`;
  }

  /** A letter of the account: a failure of the mail is logged, the answer of the page stays the same. */
  private async send(to: string, letter: Letter) {
    if (!this.env.appUrl || !this.mail.on) {
      this.log.warn('Email not sent: SMTP_URL / APP_URL is not configured');
      return;
    }
    await this.mail.sendAccount(to, letter).catch((err: Error) => this.log.error(`Email not sent: ${err.message}`));
  }
}

/** The password error of setPassword (`newPassword`) under the field of this form. */
function renamed(err: unknown, field: string): unknown {
  const body = (err as { getResponse?: () => unknown }).getResponse?.() as
    { message?: string; errors?: { field: string; message: string }[] } | undefined;
  if (!body?.errors) return err;
  return fieldError(field, body.errors[0]?.message ?? body.message ?? 'Пароль не підходить');
}
