import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { returned } from '../common/utils/sql.utils.js';
import { Account } from '../auth/entities/account.entity.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type {
  ActivityItem,
  BoardColumnView,
  HomeView,
  MyIssueItem,
  PersonItem,
  ProjectListItem,
  ProjectMembersView,
  ProjectMemberView,
  ProjectView,
} from '../shared/interfaces/project.interface.js';
import { issueKey } from '../issues/utils/issue.utils.js';
import { AccessService } from './access.service.js';
import { BoardColumn } from './entities/board-column.entity.js';
import { ProjectStar } from './entities/project-star.entity.js';
import { Project } from './entities/project.entity.js';
import type {
  AddMembersDto,
  CreateColumnDto,
  CreateProjectDto,
  UpdateColumnDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './projects.dto.js';
import { DEFAULT_TEMPLATE, MANAGER_ROLES, MAX_COLUMNS, PALETTE, TEMPLATES } from './projects.constants.js';
import { RANK_STEP } from '../issues/utils/rank.utils.js';
import { personOf } from './utils/project.utils.js';
import { isMainAdmin } from '../common/utils/entity-scope.utils.js';

interface ProjectRow {
  id: string;
  key: string;
  name: string;
  type: ProjectListItem['type'];
  color: string;
  lead_id: string | null;
  lead_name: string | null;
  starred: boolean;
  open_issues: string;
  in_progress: string;
  wip_limit: string | null;
  updated: Date;
  archived_at: Date | null;
  created_by: string | null;
  member_role: 'member' | 'viewer' | null;
  deadline_date: string | null;
  deadline_time: string | null;
  progress: number;
  company_id: string;
  company_name: string;
}

/**
 * The progress of a project, 0–100: by the hours when its issues are estimated (logged / logged + left; a finished
 * issue has nothing left), otherwise the share of the finished issues. Epics are not counted — their issues are.
 */
export const progressSql = (project: string) => `(
  SELECT coalesce(CASE WHEN count(t.est) > 0
                       THEN round(100.0 * sum(t.spent) FILTER (WHERE t.est IS NOT NULL)
                                  / nullif(sum(t.spent + t.rem) FILTER (WHERE t.est IS NOT NULL), 0))
                       ELSE round(100.0 * count(*) FILTER (WHERE t.done) / nullif(count(*), 0)) END, 0)::int
    FROM (SELECT x.estimate_minutes AS est, s.spent, (cc.category = 'done') AS done,
                 CASE WHEN cc.category = 'done' THEN 0
                      ELSE coalesce(x.remaining_minutes, greatest(0, coalesce(x.estimate_minutes, 0) - s.spent)) END AS rem
            FROM issues x
            JOIN board_columns cc ON cc.id = x.column_id
            CROSS JOIN LATERAL (SELECT coalesce(sum(w.minutes), 0)::int AS spent
                                  FROM issue_worklogs w WHERE w.issue_id = x.id) s
           WHERE x.project_id = ${project} AND x.type <> 'epic') t)`;

const PRIORITY_ORDER = `array_position(ARRAY['highest','high','medium','low','lowest']::varchar[], i.priority)`;

/** Projects, their columns, stars and the start page — all inside the legal entity of the user. */
@Injectable()
export class ProjectsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(BoardColumn) private readonly columns: Repository<BoardColumn>,
    @InjectRepository(ProjectStar) private readonly stars: Repository<ProjectStar>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  private async rows(user: ProjectsUser, where = '', params: unknown[] = []): Promise<ProjectListItem[]> {
    // the main administrator without a company named: the projects of every company
    const entity = this.access.scopeOf(user);
    const admin = isMainAdmin(user);
    const rows: ProjectRow[] = await this.db.query(
      `SELECT p.id, p.key, p.name, p.type, p.color, p.lead_id, a.full_name AS lead_name, p.archived_at,
              (s.account_id IS NOT NULL) AS starred, p.created_by,
              to_char(p.deadline_date, 'YYYY-MM-DD') AS deadline_date, p.deadline_time, ${progressSql('p.id')} AS progress,
              (SELECT pm.role FROM project_members pm WHERE pm.project_id = p.id AND pm.account_id = $2) AS member_role,
              count(i.id) FILTER (WHERE c.category <> 'done') AS open_issues,
              count(i.id) FILTER (WHERE c.category = 'progress') AS in_progress,
              (SELECT sum(w.wip_limit) FROM board_columns w WHERE w.project_id = p.id) AS wip_limit,
              greatest(p.updated_at, max(i.updated_at)) AS updated,
              le.id AS company_id, le.name AS company_name
         FROM projects p
         JOIN legal_entities le ON le.id = p.legal_entity_id
         LEFT JOIN accounts a ON a.id = p.lead_id
         LEFT JOIN project_stars s ON s.project_id = p.id AND s.account_id = $2
         LEFT JOIN issues i ON i.project_id = p.id
         LEFT JOIN board_columns c ON c.id = i.column_id
        WHERE ($1::uuid IS NULL OR p.legal_entity_id = $1) ${this.access.visibleSql(user, 'p', 2)} ${where}
        GROUP BY p.id, a.full_name, s.account_id, le.id
        ORDER BY (s.account_id IS NOT NULL) DESC, updated DESC`,
      [entity, user.id, ...params],
    );
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      type: r.type,
      color: r.color,
      lead: r.lead_id && r.lead_name ? { id: r.lead_id, fullName: r.lead_name } : null,
      starred: r.starred,
      openIssues: Number(r.open_issues),
      inProgress: Number(r.in_progress),
      wipLimit: r.wip_limit === null ? null : Number(r.wip_limit),
      updatedAt: new Date(r.updated).toISOString(),
      archived: !!r.archived_at,
      // a viewer of the project (or a colleague in a project of the company) does not create issues
      canEdit:
        this.access.isManager(user) || r.lead_id === user.id || r.created_by === user.id || r.member_role === 'member',
      deadlineDate: r.deadline_date,
      deadlineTime: r.deadline_time,
      progress: Number(r.progress ?? 0),
      // the main administrator sees every company — each project says whose it is
      company: admin ? { id: r.company_id, name: r.company_name } : null,
    }));
  }

  list(user: ProjectsUser): Promise<ProjectListItem[]> {
    return this.rows(user);
  }

  async home(user: ProjectsUser): Promise<HomeView> {
    const entity = this.access.scopeOf(user);
    const recent = (await this.rows(user, 'AND p.archived_at IS NULL')).slice(0, 6);
    const mine = `FROM issues i
         JOIN board_columns c ON c.id = i.column_id
         JOIN projects p ON p.id = i.project_id
        WHERE ($1::uuid IS NULL OR i.legal_entity_id = $1) AND i.assignee_id = $2 AND c.category <> 'done' AND p.archived_at IS NULL
          ${this.access.visibleSql(user, 'p', 2)}`;
    const assigned: (Omit<MyIssueItem, 'key' | 'dueDate'> & {
      project_key: string;
      number: number;
      due_date: string | null;
      project_color: string;
    })[] = await this.db.query(
      `SELECT p.key AS project_key, i.number, i.title, i.type, i.priority, c.name AS status, c.category,
              to_char(i.due_date, 'YYYY-MM-DD') AS due_date, p.color AS project_color
         ${mine}
        ORDER BY i.due_date ASC NULLS LAST, ${PRIORITY_ORDER}, i.updated_at DESC
        LIMIT 10`,
      [entity, user.id],
    );
    const [{ total }] = await this.db.query(`SELECT count(*)::int AS total ${mine}`, [entity, user.id]);
    const activity: {
      id: string;
      actor_id: string | null;
      actor_name: string | null;
      project_key: string;
      number: number;
      title: string;
      kind: string;
      field: string | null;
      to_value: string | null;
      at: Date;
    }[] = await this.db.query(
      `SELECT e.id, e.actor_id, a.full_name AS actor_name, p.key AS project_key, i.number, i.title, e.kind,
              e.field, CASE WHEN e.field = 'description' THEN NULL ELSE e.to_value END AS to_value, e.at
         FROM issue_events e
         JOIN issues i ON i.id = e.issue_id
         JOIN projects p ON p.id = i.project_id
         LEFT JOIN accounts a ON a.id = e.actor_id
        WHERE ($1::uuid IS NULL OR i.legal_entity_id = $1) AND (i.assignee_id = $2 OR i.reporter_id = $2)
          AND e.actor_id IS DISTINCT FROM $2 AND e.at > now() - interval '30 days'
          ${this.access.visibleSql(user, 'p', 2)}
        ORDER BY e.at DESC
        LIMIT 12`,
      [entity, user.id],
    );
    return {
      recent,
      assigned: assigned.map((r) => ({
        key: issueKey(r.project_key, r.number),
        title: r.title,
        type: r.type,
        priority: r.priority,
        status: r.status,
        category: r.category,
        dueDate: r.due_date,
        projectColor: r.project_color,
      })),
      assignedTotal: total,
      activity: activity.map((r): ActivityItem => ({
        id: r.id,
        actor: r.actor_id && r.actor_name ? { id: r.actor_id, fullName: r.actor_name } : null,
        issueKey: issueKey(r.project_key, r.number),
        issueTitle: r.title,
        kind: r.kind,
        field: r.field,
        to: r.to_value,
        at: new Date(r.at).toISOString(),
      })),
    };
  }

  async people(user: ProjectsUser): Promise<PersonItem[]> {
    const rows = await this.accounts.find({
      where: { legalEntityId: this.access.entityOf(user), isActive: true },
      order: { fullName: 'ASC' },
    });
    return rows.map((a) => ({ id: a.id, fullName: a.fullName, email: a.email }));
  }

  /** The account must be a colleague: an active account of the same legal entity. */
  async assertPerson(user: ProjectsUser, id: string | null | undefined) {
    if (!id) return;
    const found = await this.accounts.existsBy({ id, legalEntityId: this.access.entityOf(user), isActive: true });
    if (!found) throw new BadRequestException('Такого користувача немає у вашій юрособі');
  }

  async create(user: ProjectsUser, dto: CreateProjectDto, ip: string | null): Promise<ProjectView> {
    const entity = this.access.entityOf(user);
    if (await this.projects.existsBy({ legalEntityId: entity, key: dto.key })) {
      throw new ConflictException(`Ключ ${dto.key} уже має інший проєкт — оберіть інший`);
    }
    const template = TEMPLATES[dto.template ?? DEFAULT_TEMPLATE[dto.type ?? 'scrum']]!;
    const type = dto.template ? template.type : (dto.type ?? template.type);
    const count = await this.projects.countBy({ legalEntityId: entity });
    const id = await this.db.transaction(async (m) => {
      const project = await m.getRepository(Project).save(
        m.getRepository(Project).create({
          legalEntityId: entity,
          key: dto.key,
          name: dto.name,
          type,
          description: dto.description?.trim() || null,
          color: dto.color ?? PALETTE[count % PALETTE.length]!,
          leadId: user.id,
          createdBy: user.id,
        }),
      );
      await m.getRepository(BoardColumn).insert(
        template.columns.map((c, position) => ({
          projectId: project.id,
          name: c.name,
          category: c.category,
          position,
          wipLimit: c.wipLimit ?? null,
        })),
      );
      await m.getRepository(ProjectStar).insert({ accountId: user.id, projectId: project.id });
      return project.id;
    });
    await this.audit.record(user, 'CREATE', 'project', id, ['name', 'key', 'type'], ip);
    return this.view(user, dto.key);
  }

  // ── access: the members of a project ─────────────────────────────────────

  async members(user: ProjectsUser, key: string): Promise<ProjectMembersView> {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    return this.membersOf(user, project);
  }

  private async membersOf(user: ProjectsUser, project: Project): Promise<ProjectMembersView> {
    const entity = this.access.entityOf(user);
    const rows: { id: string; full_name: string; email: string; role: string | null; created_at: Date | null }[] =
      await this.db.query(
        `SELECT a.id, a.full_name, a.email, m.role, m.created_at
           FROM accounts a
           LEFT JOIN project_members m ON m.account_id = a.id AND m.project_id = $2
          WHERE a.legal_entity_id = $1 AND a.is_active
          ORDER BY a.full_name`,
        [entity, project.id],
      );
    const members: ProjectMemberView[] = [];
    const candidates: PersonItem[] = [];
    for (const r of rows) {
      if (r.id === project.leadId) {
        members.push({ id: r.id, fullName: r.full_name, email: r.email, role: 'lead', addedAt: null });
      } else if (r.role === 'member' || r.role === 'viewer') {
        members.push({
          id: r.id,
          fullName: r.full_name,
          email: r.email,
          role: r.role,
          addedAt: r.created_at ? new Date(r.created_at).toISOString() : null,
        });
      } else {
        candidates.push({ id: r.id, fullName: r.full_name, email: r.email });
      }
    }
    // the lead first, then by name
    members.sort((a, b) => Number(b.role === 'lead') - Number(a.role === 'lead'));
    return { members, candidates };
  }

  async addMembers(user: ProjectsUser, key: string, dto: AddMembersDto, ip: string | null) {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    const ids = [...new Set(dto.accountIds)];
    const found: { id: string }[] = await this.db.query(
      `SELECT id FROM accounts WHERE id = ANY($1) AND legal_entity_id = $2 AND is_active`,
      [ids, this.access.entityOf(user)],
    );
    if (found.length !== ids.length) throw new BadRequestException('Когось із цих людей немає у вашій юрособі');
    const added: { account_id: string }[] = await this.db.query(
      `INSERT INTO project_members (project_id, account_id, role, added_by)
       SELECT $1, id, $3, $4 FROM unnest($2::uuid[]) AS t(id) WHERE id IS DISTINCT FROM $5
       ON CONFLICT (project_id, account_id) DO UPDATE SET role = EXCLUDED.role
       RETURNING account_id`,
      [project.id, ids, dto.role, user.id, project.leadId],
    );
    await this.audit.record(user, 'CREATE', 'project_member', project.id, ['accounts', 'role'], ip);
    // a letter «you were added to the project» — through the queue of notifications
    await this.db.query(
      `INSERT INTO notification_queue (account_id, project_id, kind, items, send_after)
       SELECT id, $2, 'member', jsonb_build_array(jsonb_build_object('actorId', $3::text, 'role', $4::text)), now()
         FROM unnest($1::uuid[]) AS t(id) WHERE id <> $3::uuid`,
      [added.map((a) => a.account_id), project.id, user.id, dto.role],
    );
    return this.membersOf(user, project);
  }

  async updateMember(user: ProjectsUser, key: string, id: string, dto: UpdateMemberDto, ip: string | null) {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    const done = await this.db.query(
      `UPDATE project_members SET role = $3 WHERE project_id = $1 AND account_id = $2 RETURNING account_id`,
      [project.id, id, dto.role],
    );
    if (!returned(done).length) throw new NotFoundException('Цієї людини немає в проєкті');
    await this.audit.record(user, 'UPDATE', 'project_member', project.id, ['role'], ip);
    return this.membersOf(user, project);
  }

  async removeMember(user: ProjectsUser, key: string, id: string, ip: string | null) {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    if (id === project.leadId) {
      throw new BadRequestException('Керівника проєкту змінюють у «Загальних» — прибрати його звідси не можна');
    }
    await this.db.query(`DELETE FROM project_members WHERE project_id = $1 AND account_id = $2`, [project.id, id]);
    await this.audit.record(user, 'DELETE', 'project_member', project.id, ['account'], ip);
    return this.membersOf(user, project);
  }

  /** Who may take the issues of the project: the managers of the legal entity, its lead and author, its members. */
  async assignables(user: ProjectsUser, project: Project): Promise<PersonItem[]> {
    const rows: { id: string; full_name: string; email: string }[] = await this.db.query(
      `SELECT a.id, a.full_name, a.email FROM accounts a
        WHERE a.legal_entity_id = $1 AND a.is_active
          AND (a.role = ANY($3) OR a.id = $4 OR a.id = $5
               OR EXISTS (SELECT 1 FROM project_members m
                           WHERE m.project_id = $2 AND m.account_id = a.id AND m.role = 'member'))
        ORDER BY a.full_name`,
      [this.access.entityOf(user), project.id, MANAGER_ROLES, project.leadId, project.createdBy],
    );
    return rows.map((r) => ({ id: r.id, fullName: r.full_name, email: r.email }));
  }

  /** The assignee of an issue: a colleague who works in the project (not a viewer, not a stranger to it). */
  async assertAssignee(user: ProjectsUser, project: Project, id: string | null | undefined) {
    if (!id) return;
    await this.assertPerson(user, id);
    if (!(await this.access.canWork(project, id))) {
      throw new BadRequestException(
        'Ця людина не працює в проєкті — додайте її учасником у налаштуваннях проєкту, розділ «Доступ»',
      );
    }
  }

  private columnView(c: BoardColumn): BoardColumnView {
    return { id: c.id, name: c.name, category: c.category, position: c.position, wipLimit: c.wipLimit };
  }

  async columnsOf(projectId: string): Promise<BoardColumn[]> {
    return this.columns.find({ where: { projectId }, order: { position: 'ASC' } });
  }

  async view(user: ProjectsUser, key: string): Promise<ProjectView> {
    const project = await this.access.project(user, key);
    const [columns, lead, starred, labels, [{ progress }]] = await Promise.all([
      this.columnsOf(project.id),
      project.leadId ? this.accounts.findOneBy({ id: project.leadId }) : null,
      this.stars.existsBy({ accountId: user.id, projectId: project.id }),
      this.db.query(`SELECT DISTINCT unnest(labels) AS label FROM issues WHERE project_id = $1 ORDER BY 1 LIMIT 100`, [
        project.id,
      ]) as Promise<{ label: string }[]>,
      this.db.query(`SELECT ${progressSql('$1')} AS progress`, [project.id]) as Promise<{ progress: number }[]>,
    ]);
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      type: project.type,
      description: project.description ?? '',
      color: project.color,
      lead: personOf(lead),
      starred,
      archived: !!project.archivedAt,
      columns: columns.map((c) => this.columnView(c)),
      canManage: this.access.canManage(user, project),
      canEdit: this.access.canEdit(project),
      myRole: project.role,
      labels: labels.map((l) => l.label),
      startDate: project.startDate,
      startTime: project.startTime,
      deadlineDate: project.deadlineDate,
      deadlineTime: project.deadlineTime,
      remindDays: project.remindDays ?? [],
      progress: Number(progress ?? 0),
    };
  }

  async update(user: ProjectsUser, key: string, dto: UpdateProjectDto, ip: string | null): Promise<ProjectView> {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    if (dto.leadId !== undefined) await this.assertPerson(user, dto.leadId);
    const changes: Partial<Project> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.description !== undefined) changes.description = dto.description?.trim() || null;
    if (dto.color !== undefined) changes.color = dto.color;
    if (dto.leadId !== undefined) changes.leadId = dto.leadId;
    if (dto.archived !== undefined) changes.archivedAt = dto.archived ? (project.archivedAt ?? new Date()) : null;
    if (dto.startDate !== undefined) changes.startDate = dto.startDate;
    if (dto.startTime !== undefined) changes.startTime = dto.startTime;
    if (dto.startDate === null) changes.startTime = null;
    if (dto.deadlineDate !== undefined) changes.deadlineDate = dto.deadlineDate;
    if (dto.deadlineTime !== undefined) changes.deadlineTime = dto.deadlineTime;
    if (dto.deadlineDate === null) changes.deadlineTime = null;
    if (dto.remindDays !== undefined) changes.remindDays = [...new Set(dto.remindDays)].sort((a, b) => b - a);
    // a new deadline — the reminders start over
    if (dto.deadlineDate !== undefined && dto.deadlineDate !== project.deadlineDate) changes.deadlineRemindedOn = null;
    const start = changes.startDate !== undefined ? changes.startDate : project.startDate;
    const end = changes.deadlineDate !== undefined ? changes.deadlineDate : project.deadlineDate;
    if (start && end && start > end) throw new BadRequestException('Початок проєкту не може бути пізніше за дедлайн');
    if (Object.keys(changes).length) {
      await this.projects.update(project.id, changes);
      await this.audit.record(user, 'UPDATE', 'project', project.id, Object.keys(changes), ip);
    }
    return this.view(user, project.key);
  }

  async star(user: ProjectsUser, key: string, on: boolean): Promise<{ starred: boolean }> {
    const project = await this.access.project(user, key);
    if (on) await this.stars.upsert({ accountId: user.id, projectId: project.id }, ['accountId', 'projectId']);
    else await this.stars.delete({ accountId: user.id, projectId: project.id });
    return { starred: on };
  }

  async addColumn(user: ProjectsUser, key: string, dto: CreateColumnDto, ip: string | null): Promise<ProjectView> {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    this.access.assertOpen(project);
    const existing = await this.columnsOf(project.id);
    if (existing.length >= MAX_COLUMNS) throw new BadRequestException(`Не більше ${MAX_COLUMNS} колонок на дошці`);
    // a new column goes before the first «done» one (as in Jira), or at the end
    const doneAt = existing.findIndex((c) => c.category === 'done');
    const position = dto.category === 'done' || doneAt < 0 ? existing.length : doneAt;
    await this.db.transaction(async (m) => {
      const repo = m.getRepository(BoardColumn);
      for (const c of existing.filter((c) => c.position >= position)) {
        await repo.update(c.id, { position: c.position + 1 });
      }
      await repo.insert({
        projectId: project.id,
        name: dto.name,
        category: dto.category,
        position,
        wipLimit: dto.wipLimit ?? null,
      });
    });
    await this.audit.record(user, 'CREATE', 'column', project.id, ['name', 'category'], ip);
    return this.view(user, project.key);
  }

  private async column(projectId: string, id: string): Promise<BoardColumn> {
    const column = await this.columns.findOneBy({ id, projectId });
    if (!column) throw new NotFoundException('Колонку не знайдено');
    return column;
  }

  async updateColumn(
    user: ProjectsUser,
    key: string,
    id: string,
    dto: UpdateColumnDto,
    ip: string | null,
  ): Promise<ProjectView> {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    this.access.assertOpen(project);
    const column = await this.column(project.id, id);
    const changes: Partial<BoardColumn> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.category !== undefined) changes.category = dto.category;
    if (dto.wipLimit !== undefined) changes.wipLimit = dto.wipLimit;
    await this.db.transaction(async (m) => {
      const repo = m.getRepository(BoardColumn);
      if (Object.keys(changes).length) await repo.update(column.id, changes);
      if (dto.position !== undefined && dto.position !== column.position) {
        const order = (await repo.find({ where: { projectId: project.id }, order: { position: 'ASC' } })).filter(
          (c) => c.id !== column.id,
        );
        order.splice(Math.min(dto.position, order.length), 0, column);
        for (const [position, c] of order.entries()) {
          if (c.position !== position || c.id === column.id) await repo.update(c.id, { position });
        }
      }
      if (dto.category !== undefined && dto.category !== column.category) {
        // the issues of the column follow its meaning: finished now — or not any more
        await m.query(
          dto.category === 'done'
            ? `UPDATE issues SET resolved_at = coalesce(resolved_at, now()) WHERE column_id = $1`
            : `UPDATE issues SET resolved_at = NULL WHERE column_id = $1`,
          [column.id],
        );
      }
    });
    const fields = [...Object.keys(changes), ...(dto.position !== undefined ? ['position'] : [])];
    if (fields.length) await this.audit.record(user, 'UPDATE', 'column', project.id, fields, ip);
    return this.view(user, project.key);
  }

  /**
   * Deletes a column. One with issues — only with `moveTo`: another column of the board takes them (at its end,
   * finished or not by what it means), each issue remembers the move in its history.
   */
  async removeColumn(
    user: ProjectsUser,
    key: string,
    id: string,
    ip: string | null,
    moveTo: string | null = null,
  ): Promise<ProjectView> {
    const project = await this.access.project(user, key);
    this.access.assertManage(user, project);
    this.access.assertOpen(project);
    const column = await this.column(project.id, id);
    const all = await this.columnsOf(project.id);
    if (all.length <= 1) throw new BadRequestException('На дошці має лишитися хоча б одна колонка');
    const [{ count }] = await this.db.query(`SELECT count(*)::int AS count FROM issues WHERE column_id = $1`, [
      column.id,
    ]);
    let target: BoardColumn | null = null;
    if (count > 0) {
      if (!moveTo) throw new ConflictException('У колонці є задачі — оберіть, у яку колонку їх перенести');
      if (moveTo === column.id) throw new BadRequestException('Оберіть іншу колонку для задач');
      target = await this.column(project.id, moveTo);
    }
    await this.db.transaction(async (m) => {
      if (target) {
        const ids = (
          (await m.query(`SELECT id FROM issues WHERE column_id = $1 ORDER BY rank`, [column.id])) as {
            id: string;
          }[]
        ).map((r) => r.id);
        // after the cards of the target column, in the order they had
        await m.query(
          `WITH base AS (SELECT coalesce(max(rank), 0) AS top FROM issues WHERE column_id = $2),
                moved AS (SELECT id, ord FROM unnest($1::uuid[]) WITH ORDINALITY AS t(id, ord))
           UPDATE issues i SET column_id = $2, rank = base.top + moved.ord * $4,
                  resolved_at = CASE WHEN $3 THEN coalesce(i.resolved_at, now()) ELSE NULL END,
                  updated_at = now()
             FROM moved, base WHERE i.id = moved.id`,
          [ids, target.id, target.category === 'done', RANK_STEP],
        );
        await m.query(
          `INSERT INTO issue_events (issue_id, actor_id, kind, field, from_value, to_value)
           SELECT id, $2, 'moved', 'status', $3, $4 FROM unnest($1::uuid[]) AS t(id)`,
          [ids, user.id, column.name, target.name],
        );
      }
      const repo = m.getRepository(BoardColumn);
      await repo.delete(column.id);
      for (const [position, c] of all.filter((c) => c.id !== column.id).entries()) {
        if (c.position !== position) await repo.update(c.id, { position });
      }
    });
    await this.audit.record(user, 'DELETE', 'column', project.id, target ? ['name', 'issues'] : ['name'], ip);
    return this.view(user, project.key);
  }
}
