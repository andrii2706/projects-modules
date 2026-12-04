import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { ADMIN_ROLE, BCRYPT_ROUNDS, TEMPORARY_PASSWORD_HOURS } from '../auth/auth.constants.js';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { fieldError } from '../auth/login.service.js';
import { loadEnv } from '../config/env.js';
import type {
  AdminRefusal,
  AdminUserRow,
  AdminUsersPage,
  IssuedPassword,
} from '../shared/interfaces/admin.interface.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import {
  ADMIN_ACTIONS,
  ADMIN_USERS_DEFAULT_LIMIT,
  ADMIN_USERS_MAX_LIMIT,
  COMPANY_NOT_FOUND,
  USER_NOT_FOUND,
} from './admin.constants.js';
import type { AdminUsersQuery, CreateAdminUserDto, UpdateAdminUserDto } from './admin.dto.js';
import {
  accountActionProblem,
  clampLimit,
  companyProblem,
  temporaryPassword,
  userFilter,
  type AccountAction,
} from './utils/admin.utils.js';

interface UserDbRow {
  id: string;
  email: string;
  full_name: string;
  role: string;
  legal_entity_id: string | null;
  company_name: string | null;
  is_active: boolean;
  locked_until: Date | null;
  mfa_enabled_at: Date | null;
  must_change_password: boolean;
  temporary_password_expires_at: Date | null;
  last_sign_in: Date | null;
  created_at: Date;
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/**
 * Every account of the module, as the main administrator manages them (as in «Військовий облік»): he creates one
 * with a temporary password (shown to him once — the person changes it at the first sign-in), changes the role and
 * the company, switches it off and on, lifts a lock of the sign-in, resets the code from the phone or the password.
 * Every change is in the journal (the names of the fields only); the log names ids only.
 */
@Injectable()
export class AdminUsersService {
  private readonly log = new Logger('AdminUsers');
  private readonly env = loadEnv();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly audit: AuditService,
  ) {}

  async list(actor: ProjectsUser, query: AdminUsersQuery): Promise<AdminUsersPage> {
    const limit = clampLimit(query.limit, ADMIN_USERS_DEFAULT_LIMIT, ADMIN_USERS_MAX_LIMIT);
    const offset = Math.max(0, Math.floor(query.offset ?? 0));
    const filter = userFilter(query);
    const where = filter.where.length ? `WHERE ${filter.where.join(' AND ')}` : '';
    const n = filter.params.length;
    const [rows, [{ total }]] = await Promise.all([
      this.db.query<UserDbRow[]>(
        `${this.select()} ${where} ORDER BY a.full_name, a.email LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...filter.params, limit, offset],
      ),
      this.db.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM accounts a LEFT JOIN legal_entities le ON le.id = a.legal_entity_id ${where}`,
        filter.params,
      ),
    ]);
    return { rows: rows.map((r) => this.view(r, actor)), total, limit, offset };
  }

  async one(actor: ProjectsUser, id: string): Promise<AdminUserRow> {
    const [row] = await this.db.query<UserDbRow[]>(`${this.select()} WHERE a.id = $1`, [id]);
    if (!row) throw new NotFoundException(USER_NOT_FOUND);
    return this.view(row, actor);
  }

  /** A new account with a temporary password: the person sets his own at the first sign-in, then the code. */
  async create(actor: ProjectsUser, dto: CreateAdminUserDto, ip: string | null): Promise<IssuedPassword> {
    const email = dto.email.trim().toLowerCase();
    if (await this.accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getExists()) {
      throw fieldError('email', 'Користувач з таким email уже існує');
    }
    // the main administrator has no company; a role of a company needs one
    const legalEntityId = dto.role === ADMIN_ROLE ? null : (dto.legalEntityId ?? null);
    await this.checkCompany(dto.role, legalEntityId);
    const password = temporaryPassword();
    const expiresAt = this.temporaryUntil();
    const id = randomUUID();
    await this.accounts.insert({
      id,
      portalUserId: null,
      email,
      fullName: dto.fullName.replace(/\s+/g, ' '),
      role: dto.role,
      legalEntityId,
      isActive: true,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      passwordChangedAt: new Date(),
      mustChangePassword: true,
      temporaryPasswordExpiresAt: expiresAt,
    });
    await this.audit.record(
      { id: actor.id, legalEntityId },
      ADMIN_ACTIONS.create,
      'account',
      id,
      ['email', 'fullName', 'role', 'legalEntityId'],
      ip,
    );
    this.log.log(`Account ${id} created by the main administrator ${actor.id}`);
    return { user: await this.one(actor, id), temporaryPassword: password, expiresAt: expiresAt.toISOString() };
  }

  /** The name, the role, the company; a new role or company ends the sessions of the person. */
  async update(actor: ProjectsUser, id: string, dto: UpdateAdminUserDto, ip: string | null): Promise<AdminUserRow> {
    const account = await this.target(id);
    const role = dto.role ?? account.role;
    const legalEntityId =
      role === ADMIN_ROLE ? null : dto.legalEntityId !== undefined ? dto.legalEntityId : account.legalEntityId;
    const changes: Partial<Account> = {};
    if (dto.fullName !== undefined && dto.fullName.replace(/\s+/g, ' ') !== account.fullName) {
      changes.fullName = dto.fullName.replace(/\s+/g, ' ');
    }
    if (role !== account.role) {
      this.allowed('role', actor, account);
      changes.role = role;
    }
    if (legalEntityId !== account.legalEntityId) {
      this.allowed('company', actor, account);
      changes.legalEntityId = legalEntityId;
    }
    if (changes.role !== undefined || changes.legalEntityId !== undefined) {
      await this.checkCompany(role, legalEntityId);
      changes.sessionVersion = account.sessionVersion + 1;
    }
    const fields = Object.keys(changes).filter((f) => f !== 'sessionVersion');
    if (fields.length) {
      await this.accounts.update(id, changes);
      await this.audit.record(
        { id: actor.id, legalEntityId: legalEntityId ?? account.legalEntityId },
        ADMIN_ACTIONS.update,
        'account',
        id,
        fields,
        ip,
      );
    }
    return this.one(actor, id);
  }

  /** Switched off: the sessions end at once, the sign-in is refused. */
  block(actor: ProjectsUser, id: string, ip: string | null) {
    return this.change(actor, id, 'block', ip, (a) => ({ isActive: false, sessionVersion: a.sessionVersion + 1 }), [
      'isActive',
    ]);
  }

  unblock(actor: ProjectsUser, id: string, ip: string | null) {
    return this.change(actor, id, 'unblock', ip, () => ({ isActive: true }), ['isActive']);
  }

  /** The wrong passwords / codes are forgotten and the lock of the sign-in is lifted. */
  unlock(actor: ProjectsUser, id: string, ip: string | null) {
    return this.change(actor, id, 'unlock', ip, () => ({ failedCount: 0, mfaFailedCount: 0, lockedUntil: null }), [
      'lockedUntil',
    ]);
  }

  /** A lost phone: the code is off, the sessions end; the next sign-in sets it up again. */
  resetMfa(actor: ProjectsUser, id: string, ip: string | null) {
    return this.change(
      actor,
      id,
      'resetMfa',
      ip,
      (a) => ({
        mfaEnabledAt: null,
        mfaSecret: null,
        mfaLastStep: null,
        mfaRecovery: [],
        mfaFailedCount: 0,
        sessionVersion: a.sessionVersion + 1,
      }),
      ['mfa'],
    );
  }

  /** A new temporary password (shown once): the old one stops working, the sessions end, the lock is lifted. */
  async resetPassword(actor: ProjectsUser, id: string, ip: string | null): Promise<IssuedPassword> {
    const password = temporaryPassword();
    const expiresAt = this.temporaryUntil();
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await this.change(
      actor,
      id,
      'resetPassword',
      ip,
      (a) => ({
        passwordHash: hash,
        passwordChangedAt: new Date(),
        mustChangePassword: true,
        temporaryPasswordExpiresAt: expiresAt,
        failedCount: 0,
        lockedUntil: null,
        sessionVersion: a.sessionVersion + 1,
      }),
      ['password'],
    );
    return { user, temporaryPassword: password, expiresAt: expiresAt.toISOString() };
  }

  private async change(
    actor: ProjectsUser,
    id: string,
    action: AccountAction,
    ip: string | null,
    values: (a: Account) => Partial<Account>,
    fields: string[],
  ): Promise<AdminUserRow> {
    const account = await this.target(id);
    this.allowed(action, actor, account);
    await this.accounts.update(id, values(account));
    const journal = {
      block: ADMIN_ACTIONS.block,
      unblock: ADMIN_ACTIONS.unblock,
      unlock: ADMIN_ACTIONS.unlock,
      resetMfa: ADMIN_ACTIONS.resetMfa,
      resetPassword: ADMIN_ACTIONS.resetPassword,
    } as Record<AccountAction, string>;
    await this.audit.record(
      { id: actor.id, legalEntityId: account.legalEntityId },
      journal[action]!,
      'account',
      id,
      fields,
      ip,
    );
    this.log.log(`Account ${id}: ${action} by the main administrator ${actor.id}`);
    return this.one(actor, id);
  }

  private async target(id: string): Promise<Account> {
    const account = await this.accounts.findOneBy({ id });
    if (!account) throw new NotFoundException(USER_NOT_FOUND);
    return account;
  }

  private allowed(action: AccountAction, actor: ProjectsUser, account: Account) {
    const problem: AdminRefusal | null = accountActionProblem(action, actor.id, account, this.env.adminEmail);
    if (!problem) return;
    throw problem.status === 403 ? new ForbiddenException(problem.message) : new ConflictException(problem.message);
  }

  private async checkCompany(role: string, legalEntityId: string | null) {
    const problem = companyProblem(role, legalEntityId);
    if (problem) throw fieldError('legalEntityId', problem);
    if (legalEntityId && !(await this.entities.existsBy({ id: legalEntityId }))) {
      throw fieldError('legalEntityId', COMPANY_NOT_FOUND);
    }
  }

  private temporaryUntil() {
    return new Date(Date.now() + TEMPORARY_PASSWORD_HOURS * 3_600_000);
  }

  private select() {
    return `SELECT a.id, a.email, a.full_name, a.role, a.legal_entity_id, le.name AS company_name, a.is_active,
                   CASE WHEN a.locked_until > now() THEN a.locked_until END AS locked_until, a.mfa_enabled_at,
                   a.must_change_password, a.temporary_password_expires_at, a.created_at,
                   (SELECT max(l.at) FROM audit_log l WHERE l.account_id = a.id AND l.action = 'SIGN_IN') AS last_sign_in
              FROM accounts a
              LEFT JOIN legal_entities le ON le.id = a.legal_entity_id`;
  }

  private view(r: UserDbRow, actor: ProjectsUser): AdminUserRow {
    const adminEmail = this.env.adminEmail;
    return {
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      role: r.role,
      company: r.legal_entity_id && r.company_name ? { id: r.legal_entity_id, name: r.company_name } : null,
      isActive: r.is_active,
      lockedUntil: iso(r.locked_until),
      mfaEnabled: !!r.mfa_enabled_at,
      mustChangePassword: r.must_change_password,
      temporaryPasswordExpiresAt: r.must_change_password ? iso(r.temporary_password_expires_at) : null,
      lastSignInAt: iso(r.last_sign_in),
      createdAt: new Date(r.created_at).toISOString(),
      protected: r.role === ADMIN_ROLE && !!adminEmail && r.email.toLowerCase() === adminEmail,
      self: r.id === actor.id,
    };
  }
}
