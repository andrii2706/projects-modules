import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import QRCode from 'qrcode';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { loadEnv } from '../config/env.js';
import type {
  LoginChallenge,
  ProjectsUser,
  SignedInUser,
  TwoFactorSetup,
} from '../shared/interfaces/auth.interface.js';
import {
  ADMIN_ROLE,
  BCRYPT_ROUNDS,
  DUMMY_HASH,
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  MFA_ISSUER,
  MFA_TICKET_AUDIENCE,
  MFA_TICKET_MINUTES,
  THIS_MODULE,
} from './auth.constants.js';
import { Account } from './entities/account.entity.js';
import { SessionService } from './session.service.js';
import { passwordProblems } from './utils/password.utils.js';
import {
  isRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUrl,
  recoveryHash,
  verifyTotp,
} from './utils/totp.utils.js';

/** The hidden columns an account is read with for the sign-in. */
const SECRET_COLUMNS = ['passwordHash', 'mfaSecret', 'mfaLastStep', 'mfaRecovery'] as const;

export const kyivTime = (d: Date) =>
  d.toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' });

/**
 * The own sign-in of this module (sold on its own, without the portal): the email and the password, then always the
 * code from the phone — the first time it is set up (a QR code, recovery codes). Wrong passwords or codes in a row
 * lock the account for a while. The main administrator never signs in here — only from the portal, as a support
 * access. The same account may come from the portal too: its rights are the same.
 */
@Injectable()
export class LoginService {
  private readonly log = new Logger('Login');
  private readonly env = loadEnv();

  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /** The account with its secrets (the hidden columns) — by email or id. */
  async withSecrets(where: { email: string } | { id: string }): Promise<Account | null> {
    const q = this.accounts.createQueryBuilder('a').addSelect(SECRET_COLUMNS.map((c) => `a.${c}`));
    if ('email' in where) q.where('lower(a.email) = :email', { email: where.email.trim().toLowerCase() });
    else q.where('a.id = :id', { id: where.id });
    return q.getOne();
  }

  /** The password; the code from the phone is always the next step (set up the first time). */
  async login(email: string, password: string, ip: string | null): Promise<LoginChallenge> {
    const account = await this.withSecrets({ email });
    if (!account?.passwordHash || !account.isActive) {
      // the same time and the same answer: nobody learns which emails have an account
      await bcrypt.compare(password, DUMMY_HASH);
      throw new UnauthorizedException('Невірний email або пароль');
    }
    this.notLocked(account);
    if (!(await bcrypt.compare(password, account.passwordHash))) {
      await this.failed(account, 'failedCount');
      throw new UnauthorizedException('Невірний email або пароль');
    }
    if (account.role === ADMIN_ROLE) {
      throw new ForbiddenException('Головний адміністратор входить лише з порталу — як сервісний доступ');
    }
    if (!account.legalEntityId) throw new ForbiddenException('Обліковий запис не прив’язано до компанії');
    await this.accounts.update(account.id, { failedCount: 0, lockedUntil: null });
    const step = account.mfaEnabledAt ? 'CODE' : 'SETUP';
    await this.audit.record(account, 'LOGIN_PASSWORD', 'account', account.id, [], ip);
    return { twoFactor: step, ...(await this.ticket(account.id, step)) };
  }

  /** The second step: a code from the app or a recovery code. */
  async loginCode(ticket: string, code: string, res: Response, ip: string | null): Promise<SignedInUser> {
    const account = await this.fromTicket(ticket, 'CODE');
    await this.check(account, code);
    return this.signIn(account, res, ip);
  }

  /** The first sign-in: a new key of the app (a QR code)… */
  async loginSetup(ticket: string): Promise<TwoFactorSetup> {
    const account = await this.fromTicket(ticket, 'SETUP');
    if (account.mfaEnabledAt) throw new ConflictException('Вхід з кодом уже увімкнено — увійдіть ще раз');
    const secret = newTotpSecret();
    await this.accounts.update(account.id, { mfaSecret: secret });
    const url = otpauthUrl(MFA_ISSUER, account.email, secret);
    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
    return {
      secret: secret.replace(/(.{4})/g, '$1 ').trim(),
      otpauthUrl: url,
      qr: { size: qr.size, cells: Array.from(qr.data, (c) => (c ? '1' : '0')).join('') },
    };
  }

  /** …and the first right code turns it on and signs in; the recovery codes are shown once. */
  async loginEnable(ticket: string, code: string, res: Response, ip: string | null) {
    const account = await this.fromTicket(ticket, 'SETUP');
    if (account.mfaEnabledAt) throw new ConflictException('Вхід з кодом уже увімкнено — увійдіть ще раз');
    const step = account.mfaSecret ? verifyTotp(account.mfaSecret, code, null) : null;
    if (step === null) {
      throw new BadRequestException({
        message: 'Код не підходить',
        errors: [
          {
            field: 'code',
            message: 'Код не підходить. Перевірте, що відсканували саме цей QR-код і що час на телефоні правильний.',
          },
        ],
      });
    }
    const codes = newRecoveryCodes();
    await this.accounts.update(account.id, {
      mfaEnabledAt: new Date(),
      mfaLastStep: String(step),
      mfaFailedCount: 0,
      mfaRecovery: codes.map((c) => recoveryHash(c, this.env.recoveryPepper)),
    });
    await this.audit.record(account, 'MFA_ENABLE', 'account', account.id, [], ip);
    return { user: await this.signIn(account, res, ip), recoveryCodes: codes };
  }

  /** A new password of the signed-in person; his other sessions end. */
  async changePassword(user: ProjectsUser, current: string, next: string, res: Response, ip: string | null) {
    const account = await this.withSecrets({ id: user.id });
    if (!account?.passwordHash || !(await bcrypt.compare(current, account.passwordHash))) {
      throw fieldError('currentPassword', 'Поточний пароль невірний');
    }
    await this.setPassword(account, next);
    const fresh = (await this.accounts.findOneBy({ id: account.id }))!;
    await this.sessions.issue(res, { ...fresh, legalEntityId: user.legalEntityId }, undefined, 'login');
    await this.audit.record(user, 'PASSWORD_CHANGE', 'account', account.id, [], ip);
    return this.view(fresh);
  }

  /** Checks the policy and stores a new password; the older sessions of the account end. */
  async setPassword(account: Account, password: string) {
    const problems = passwordProblems(password, account.email);
    if (problems.length) throw fieldError('newPassword', `Потрібно: ${problems.join(', ')}`);
    if (account.passwordHash && (await bcrypt.compare(password, account.passwordHash))) {
      throw fieldError('newPassword', 'Новий пароль має відрізнятися від поточного');
    }
    await this.accounts.update(account.id, {
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      passwordChangedAt: new Date(),
      mustChangePassword: false,
      failedCount: 0,
      lockedUntil: null,
      sessionVersion: account.sessionVersion + 1,
    });
  }

  private async signIn(account: Account, res: Response, ip: string | null): Promise<SignedInUser> {
    await this.accounts.update(account.id, { lastSeenAt: new Date() });
    await this.sessions.issue(res, account, undefined, 'login');
    await this.audit.record(account, 'SIGN_IN', 'account', account.id, [], ip);
    return this.view(account);
  }

  private view(a: Account): SignedInUser {
    return {
      id: a.id,
      email: a.email,
      fullName: a.fullName,
      role: a.role,
      legalEntityId: a.legalEntityId,
      mustChangePassword: false,
    };
  }

  /** A code from the app (never the same step twice) or a recovery code (used up); wrong ones lock. */
  private async check(account: Account, code: string) {
    this.notLocked(account);
    if (isRecoveryCode(code)) {
      const hash = recoveryHash(code, this.env.recoveryPepper);
      if (account.mfaRecovery.includes(hash)) {
        await this.accounts.update(account.id, {
          mfaRecovery: account.mfaRecovery.filter((h) => h !== hash),
          mfaFailedCount: 0,
        });
        return;
      }
    } else if (account.mfaSecret) {
      const last = account.mfaLastStep === null ? null : Number(account.mfaLastStep);
      const step = verifyTotp(account.mfaSecret, code, last);
      if (step !== null) {
        await this.accounts.update(account.id, { mfaLastStep: String(step), mfaFailedCount: 0 });
        return;
      }
    }
    const left = await this.failed(account, 'mfaFailedCount');
    throw new UnauthorizedException(
      `Невірний код. Перевірте, що час на телефоні правильний. Залишилось спроб: ${left}`,
    );
  }

  private notLocked(account: Account) {
    if (account.lockedUntil && account.lockedUntil > new Date()) {
      throw new UnauthorizedException(`Забагато невдалих спроб. Вхід заблоковано до ${kyivTime(account.lockedUntil)}`);
    }
  }

  /** One more wrong password / code: the account locks at MAX_FAILED_LOGINS; the attempts left. */
  private async failed(account: Account, counter: 'failedCount' | 'mfaFailedCount'): Promise<number> {
    const failed = account[counter] + 1;
    if (failed >= MAX_FAILED_LOGINS) {
      const until = new Date(Date.now() + LOCKOUT_MINUTES * 60_000);
      await this.accounts.update(account.id, { [counter]: 0, lockedUntil: until });
      this.log.warn(`Account ${account.id} locked until ${until.toISOString()}`);
      throw new UnauthorizedException(`Забагато невдалих спроб. Вхід заблоковано до ${kyivTime(until)}`);
    }
    await this.accounts.update(account.id, { [counter]: failed });
    return MAX_FAILED_LOGINS - failed;
  }

  /** The ticket between the password and the code: this account, this step, a few minutes. */
  private async ticket(sub: string, step: 'CODE' | 'SETUP') {
    const expires = Math.floor(Date.now() / 1000) + MFA_TICKET_MINUTES * 60;
    const ticket = await new SignJWT({ step })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sub)
      .setIssuer(THIS_MODULE)
      .setAudience(MFA_TICKET_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(this.env.sessionSecret);
    return { ticket, expiresAt: new Date(expires * 1000).toISOString() };
  }

  private async fromTicket(ticket: string, step: 'CODE' | 'SETUP'): Promise<Account> {
    let sub: string | undefined;
    try {
      const { payload } = await jwtVerify(ticket, this.env.sessionSecret, {
        algorithms: ['HS256'],
        issuer: THIS_MODULE,
        audience: MFA_TICKET_AUDIENCE,
      });
      if (payload['step'] === step) sub = payload.sub;
    } catch {
      sub = undefined;
    }
    const account = sub ? await this.withSecrets({ id: sub }) : null;
    if (!account?.isActive || account.role === ADMIN_ROLE || !account.legalEntityId) {
      throw new UnauthorizedException('Час на введення коду минув або вхід почато в іншій вкладці. Увійдіть ще раз.');
    }
    return account;
  }
}

/** A refusal tied to a field of the form (the same shape as the validation errors). */
export function fieldError(field: string, message: string) {
  return new BadRequestException({ message, errors: [{ field, message }] });
}
