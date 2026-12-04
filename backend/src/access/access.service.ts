import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { AuditLog } from '../audit/audit-log.entity.js';
import { AuditService } from '../audit/audit.service.js';
import { ADMIN_ROLE, INVITATION_DAYS } from '../auth/auth.constants.js';
import { AccessInvitation } from '../auth/entities/access-invitation.entity.js';
import { Account } from '../auth/entities/account.entity.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { inviteLetter } from '../auth/utils/account-letters.utils.js';
import { newLinkToken } from '../auth/utils/password.utils.js';
import { loadEnv } from '../config/env.js';
import { MailService } from '../notifications/mail.service.js';
import type { SsoTicketClaims, SupportGrant } from '../platform/contracts/session.js';
import type { AccessView, Admission, ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { InviteDto, UpdateAccessDto } from './access.dto.js';
import { isMainAdmin, requireEntity } from '../common/utils/entity-scope.utils.js';
import { canManageAccess, invitationExpiry, normalizeEmail } from './utils/access.utils.js';

/**
 * Who is in this module and with which rights — decided HERE, not by the portal. The ticket of the portal only
 * says who signed in there (password + code); the account of this module comes from an invitation of a head of
 * the company in this module, and its role and company never change by what a ticket says.
 */
@Injectable()
export class AccessService {
  private readonly log = new Logger('Access');
  private readonly env = loadEnv();

  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(AccessInvitation) private readonly invitations: Repository<AccessInvitation>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    @InjectRepository(AuditLog) private readonly journal: Repository<AuditLog>,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  /**
   * The entrance of a checked ticket: the account of this module tied to this account of the portal; the first time —
   * an account of the own sign-in with the same email and of the same company (tied now), or a new one from an
   * invitation. Or why not.
   */
  async admit(claims: SsoTicketClaims, support: SupportGrant | null): Promise<Admission> {
    let account = await this.accounts.findOneBy({ portalUserId: claims.sub });
    if (!account) {
      const email = normalizeEmail(claims.email);
      const holder = await this.accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getOne();
      if (holder) {
        // the same person signs in here by himself — tied to the portal only if the portal names the same company
        const entity = holder.legalEntityId ? await this.entities.findOneBy({ id: holder.legalEntityId }) : null;
        const sameCompany = !!entity && !!claims.company?.code && entity.edrpou === claims.company.code.trim();
        if (holder.portalUserId || !sameCompany) return { refused: holder.portalUserId ? 'no-access' : 'company' };
        await this.accounts.update(holder.id, { portalUserId: claims.sub });
        await this.audit.record(holder, 'PORTAL_LINK', 'account', holder.id, ['portalUserId']);
        account = { ...holder, portalUserId: claims.sub };
      } else {
        const invitation = await this.openInvitation(email);
        if (!invitation) return { refused: 'no-access' };
        if (invitation.legalEntityId && claims.company?.code) {
          const entity = await this.entities.findOneBy({ id: invitation.legalEntityId });
          if (entity && entity.edrpou !== claims.company.code.trim()) return { refused: 'company' };
        }
        account = await this.accounts.save(
          this.accounts.create({
            // the id of the portal, as before (the accounts of the own sign-in get a random one)
            id: claims.sub,
            portalUserId: claims.sub,
            email,
            fullName: claims.name || email,
            role: invitation.role,
            legalEntityId: invitation.legalEntityId,
            isActive: true,
            lastSeenAt: new Date(),
          }),
        );
        await this.invitations.update(invitation.id, { acceptedAt: new Date() });
        await this.audit.record(account, 'ACCESS_ACCEPT', 'account', account.id, ['role']);
      }
    }
    if (!account.isActive) return { refused: 'inactive' };
    const subject = {
      id: account.id,
      email: account.email,
      role: account.role,
      sessionVersion: account.sessionVersion,
    };
    if (support) {
      // a support access: the main administrator of this module only, to a company that is here already
      if (account.role !== ADMIN_ROLE) return { refused: 'support' };
      const code = claims.company?.code?.trim();
      const entity = code ? await this.entities.findOneBy({ edrpou: code }) : null;
      if (!entity) return { refused: 'company' };
      return { account: { ...subject, legalEntityId: entity.id } };
    }
    // the main administrator enters a company only as a support access (with a reason, read-only)
    if (account.role === ADMIN_ROLE) return { refused: 'support' };
    // the name of the portal is only a label; the role and the company stay as this module set them
    await this.accounts.update(account.id, { fullName: claims.name || account.fullName, lastSeenAt: new Date() });
    return { account: { ...subject, legalEntityId: account.legalEntityId } };
  }

  /** The people of the company here, the open invitations and the support accesses to it. */
  async list(user: ProjectsUser): Promise<AccessView> {
    const entity = this.managed(user);
    const [accounts, invitations, visits] = await Promise.all([
      this.accounts.find({ where: { legalEntityId: entity }, order: { fullName: 'ASC' } }),
      this.invitations.find({
        where: { legalEntityId: entity, acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
        order: { createdAt: 'DESC' },
      }),
      this.journal.find({
        where: { legalEntityId: entity, action: 'SUPPORT_ACCESS' },
        order: { at: 'DESC' },
        take: 20,
      }),
    ]);
    return {
      accounts: accounts.map((a) => ({
        id: a.id,
        email: a.email,
        fullName: a.fullName,
        role: a.role,
        isActive: a.isActive,
        lastSeenAt: a.lastSeenAt?.toISOString() ?? null,
        self: a.id === user.id,
      })),
      invitations: invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expiresAt: i.expiresAt.toISOString(),
      })),
      support: visits.map((v) => ({ at: v.at.toISOString(), reason: v.note ?? '' })),
    };
  }

  /** An invitation of the company; the same email invited again — a new role and 14 more days. */
  async invite(user: ProjectsUser, dto: InviteDto, ip: string | null) {
    const entity = this.managed(user);
    const email = normalizeEmail(dto.email);
    const holder = await this.accounts.createQueryBuilder('a').where('lower(a.email) = :email', { email }).getOne();
    if (holder) {
      throw new ConflictException(
        holder.legalEntityId === entity
          ? 'Ця людина вже має доступ до модуля'
          : 'Цей email уже має доступ до модуля в іншій компанії',
      );
    }
    const open = await this.invitations
      .createQueryBuilder('i')
      .where('lower(i.email) = :email AND i.legal_entity_id = :entity AND i.accepted_at IS NULL', { email, entity })
      .getOne();
    // a new link every time (the letter of an earlier invitation stops working)
    const { token, hash } = newLinkToken();
    const values = { role: dto.role, expiresAt: invitationExpiry(), invitedBy: user.id, tokenHash: hash };
    const saved = await this.invitations.save(
      open ? Object.assign(open, values) : this.invitations.create({ ...values, email, legalEntityId: entity }),
    );
    await this.audit.record(user, 'ACCESS_INVITE', 'invitation', saved.id, ['email', 'role'], ip);
    await this.sendInvitation(user, entity, saved, token);
    return { id: saved.id, email: saved.email, role: saved.role, expiresAt: saved.expiresAt.toISOString() };
  }

  async revoke(user: ProjectsUser, id: string, ip: string | null) {
    const entity = this.managed(user);
    const invitation = await this.invitations.findOneBy({ id, legalEntityId: entity, acceptedAt: IsNull() });
    if (!invitation) throw new NotFoundException('Запрошення не знайдено');
    await this.invitations.delete(invitation.id);
    await this.audit.record(user, 'ACCESS_REVOKE', 'invitation', invitation.id, [], ip);
  }

  /** A new role or on / off — for another person of the same company (never oneself, never the main administrator). */
  async update(user: ProjectsUser, id: string, dto: UpdateAccessDto, ip: string | null) {
    const entity = this.managed(user);
    const account = await this.accounts.findOneBy({ id, legalEntityId: entity });
    if (!account || account.role === ADMIN_ROLE) throw new NotFoundException('Обліковий запис не знайдено');
    if (account.id === user.id) throw new ForbiddenException('Свої права змінює інший керівник компанії');
    const changed: string[] = [];
    if (dto.role !== undefined && dto.role !== account.role) changed.push('role');
    if (dto.isActive !== undefined && dto.isActive !== account.isActive) changed.push('isActive');
    if (changed.length) {
      await this.accounts.update(account.id, {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      });
      await this.audit.record(user, 'ACCESS_UPDATE', 'account', account.id, changed, ip);
    }
    return (await this.list(user)).accounts.find((a) => a.id === account.id);
  }

  /** The letter of an invitation: the person sets a password by its link (or comes from the portal, as before). */
  private async sendInvitation(user: ProjectsUser, entityId: string, invitation: AccessInvitation, token: string) {
    if (!this.env.appUrl || !this.mail.on) return;
    const entity = await this.entities.findOneBy({ id: entityId });
    const letter = inviteLetter({
      company: entity?.name ?? '',
      by: user.fullName,
      role: invitation.role,
      url: `${this.env.appUrl}invite?token=${token}`,
      days: INVITATION_DAYS,
    });
    await this.mail
      .sendAccount(invitation.email, letter)
      .catch((err: Error) => this.log.error(`Invitation email not sent: ${err.message}`));
  }

  private openInvitation(email: string) {
    return this.invitations
      .createQueryBuilder('i')
      .where('lower(i.email) = :email AND i.accepted_at IS NULL AND i.expires_at > now()', { email })
      .orderBy('i.created_at', 'DESC')
      .getOne();
  }

  /** The company whose access the user manages; anybody else — 403. */
  private managed(user: ProjectsUser): string {
    if (!canManageAccess(user)) throw new ForbiddenException('Доступом до модуля керує керівник компанії');
    // the main administrator names the company (the selector of the page); the heads — their own
    if (isMainAdmin(user)) return requireEntity(user);
    if (!user.legalEntityId) throw new ForbiddenException('Доступом до модуля керує керівник компанії');
    return user.legalEntityId;
  }
}
