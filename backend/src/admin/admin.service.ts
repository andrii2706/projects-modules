import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { SIGNUP_ROLE } from '../auth/auth.constants.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { OfferGateService } from '../billing/offer-gate.service.js';
import { TERMS_VERSION } from '../billing/terms.constants.js';
import { kyivToday } from '../billing/utils/billing.utils.js';
import type { AdminActivityRow, AdminCompanyRow } from '../shared/interfaces/admin.interface.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import {
  ADMIN_ACTIONS,
  ADMIN_ACTIVITY_DEFAULT_LIMIT,
  ADMIN_ACTIVITY_MAX_LIMIT,
  COMPANY_NOT_FOUND,
  HEAD_ROLES,
} from './admin.constants.js';
import type { AdminActivityQuery, UpdateAdminCompanyDto } from './admin.dto.js';
import { clampLimit, offerOf, paymentOf } from './utils/admin.utils.js';

interface CompanyDbRow {
  id: string;
  name: string;
  edrpou: string;
  created_at: Date;
  source: 'portal' | 'self';
  industry: string | null;
  billing_required: boolean;
  offer_version: string | null;
  head_name: string;
  head_position: string;
  address: string;
  head_full_name: string | null;
  head_email: string | null;
  users: number;
  projects: number;
  open_issues: number;
  last_activity: Date | null;
  trial_until: string | null;
  paid_until: string | null;
}

interface ActivityDbRow {
  id: string;
  at: Date;
  company_id: string | null;
  company_name: string | null;
  account_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  fields: string[];
}

/**
 * The pages of the main administrator about the whole module: every company with its people, work, payment and
 * offer; the journal of the module. Counts and names only — no titles or texts of the work of the companies.
 */
@Injectable()
export class AdminService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly offers: OfferGateService,
    private readonly audit: AuditService,
  ) {}

  async companies(id?: string): Promise<AdminCompanyRow[]> {
    const rows: CompanyDbRow[] = await this.db.query(
      `SELECT le.id, le.name, le.edrpou, le.created_at, le.source, le.industry, le.billing_required, le.offer_version,
              le.head_name, le.head_position, le.address,
              h.full_name AS head_full_name, h.email AS head_email,
              (SELECT count(*)::int FROM accounts a WHERE a.legal_entity_id = le.id) AS users,
              (SELECT count(*)::int FROM projects p WHERE p.legal_entity_id = le.id AND p.archived_at IS NULL) AS projects,
              (SELECT count(*)::int FROM issues i JOIN projects p ON p.id = i.project_id
                WHERE i.legal_entity_id = le.id AND i.resolved_at IS NULL AND p.archived_at IS NULL) AS open_issues,
              (SELECT max(l.at) FROM audit_log l WHERE l.legal_entity_id = le.id) AS last_activity,
              to_char(s.trial_until, 'YYYY-MM-DD') AS trial_until, to_char(s.paid_until, 'YYYY-MM-DD') AS paid_until
         FROM legal_entities le
         LEFT JOIN LATERAL (
           SELECT a.full_name, a.email FROM accounts a
            WHERE a.legal_entity_id = le.id AND a.role = ANY($1) AND a.is_active
            ORDER BY array_position($1::varchar[], a.role::varchar), a.created_at
            LIMIT 1
         ) h ON true
         LEFT JOIN billing_subscriptions s ON s.legal_entity_id = le.id
        WHERE ($2::uuid IS NULL OR le.id = $2)
        ORDER BY le.name`,
      [HEAD_ROLES, id ?? null],
    );
    const today = kyivToday();
    return rows.map((r) => {
      const terms = r.trial_until ? { trialUntil: r.trial_until, paidUntil: r.paid_until } : null;
      const { payment, until } = paymentOf(r.billing_required, terms, today);
      // the offer gate decides whether the company must sign (the KEP check, OFFER_REQUIRED_FOR)
      const required = this.offers.required({ role: SIGNUP_ROLE, legalEntityId: r.id }, r.billing_required);
      return {
        id: r.id,
        name: r.name,
        edrpou: r.edrpou,
        createdAt: new Date(r.created_at).toISOString(),
        source: r.source,
        industry: r.industry,
        headName: r.head_name,
        headPosition: r.head_position,
        address: r.address,
        head: r.head_full_name ? { fullName: r.head_full_name, email: r.head_email ?? '' } : null,
        users: r.users,
        projects: r.projects,
        openIssues: r.open_issues,
        lastActivityAt: r.last_activity ? new Date(r.last_activity).toISOString() : null,
        payment,
        paymentUntil: until,
        offer: offerOf(required, r.offer_version, TERMS_VERSION),
      };
    });
  }

  async company(id: string): Promise<AdminCompanyRow> {
    const [row] = await this.companies(id);
    if (!row) throw new NotFoundException(COMPANY_NOT_FOUND);
    return row;
  }

  /** The requisites of a company; the journal keeps the names of the changed fields, never their values. */
  async updateCompany(by: ProjectsUser, id: string, dto: UpdateAdminCompanyDto, ip: string | null) {
    const entity = await this.entities.findOneBy({ id });
    if (!entity) throw new NotFoundException(COMPANY_NOT_FOUND);
    const changes: Partial<LegalEntity> = {};
    if (dto.name !== undefined && dto.name !== entity.name) changes.name = dto.name;
    if (dto.headName !== undefined && dto.headName !== entity.headName) changes.headName = dto.headName;
    if (dto.headPosition !== undefined && dto.headPosition !== entity.headPosition) {
      changes.headPosition = dto.headPosition;
    }
    if (dto.address !== undefined && dto.address !== entity.address) changes.address = dto.address;
    if (dto.industry !== undefined && dto.industry !== entity.industry) changes.industry = dto.industry;
    const fields = Object.keys(changes);
    if (fields.length) {
      await this.entities.update(id, changes);
      await this.audit.record({ id: by.id, legalEntityId: id }, ADMIN_ACTIONS.company, 'legal_entity', id, fields, ip);
    }
    return this.company(id);
  }

  /** The latest entries of the journal of the module (one company — when named), newest first. */
  async activity(query: AdminActivityQuery): Promise<AdminActivityRow[]> {
    const limit = clampLimit(query.limit, ADMIN_ACTIVITY_DEFAULT_LIMIT, ADMIN_ACTIVITY_MAX_LIMIT);
    const rows: ActivityDbRow[] = await this.db.query(
      `SELECT l.id, l.at, l.legal_entity_id AS company_id, le.name AS company_name, l.account_id,
              a.full_name AS actor_name, a.email AS actor_email, l.action, l.entity, l.entity_id, l.fields
         FROM audit_log l
         LEFT JOIN legal_entities le ON le.id = l.legal_entity_id
         LEFT JOIN accounts a ON a.id = l.account_id
        WHERE ($1::uuid IS NULL OR l.legal_entity_id = $1)
        ORDER BY l.at DESC
        LIMIT $2`,
      [query.companyId ?? null, limit],
    );
    return rows.map((r) => ({
      id: r.id,
      at: new Date(r.at).toISOString(),
      company: r.company_id && r.company_name ? { id: r.company_id, name: r.company_name } : null,
      actor: r.account_id ? { id: r.account_id, fullName: r.actor_name ?? '', email: r.actor_email ?? '' } : null,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      fields: r.fields ?? [],
    }));
  }
}
