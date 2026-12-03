import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { Account } from '../auth/entities/account.entity.js';
import { AccessService, type ReachedProject } from '../projects/access.service.js';
import { BoardColumn } from '../projects/entities/board-column.entity.js';
import type { Project } from '../projects/entities/project.entity.js';
import { DONE_VISIBLE_DAYS, MAX_CARDS_PER_COLUMN } from '../projects/projects.constants.js';
import { vocabularyOf } from '../projects/industry.constants.js';
import { ProjectsService } from '../projects/projects.service.js';
import { personOf } from '../projects/utils/project.utils.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type {
  BoardView,
  ChecklistItemView,
  ChildIssue,
  ColumnCategory,
  CommentView,
  IssueCard,
  IssueView,
  PersonRef,
  TimeFigures,
  TimeTracking,
  WorklogsView,
  WorklogView,
} from '../shared/interfaces/project.interface.js';
import { ChecklistItem } from './entities/checklist-item.entity.js';
import { IssueComment } from './entities/issue-comment.entity.js';
import { IssueEvent } from './entities/issue-event.entity.js';
import { Issue } from './entities/issue.entity.js';
import { IssueWorklog } from './entities/issue-worklog.entity.js';
import type {
  ChecklistItemDto,
  CommentDto,
  CreateIssueDto,
  CreateWorklogDto,
  MoveIssueDto,
  UpdateChecklistItemDto,
  UpdateIssueDto,
  UpdateWorklogDto,
} from './issues.dto.js';
import { formatMinutes, remainingOf } from './utils/time.utils.js';
import { historyValue, issueKey, normalizeLabels, parseIssueRef, SECRET_FIELDS } from './utils/issue.utils.js';
import { needsRenumber, RANK_STEP, rankAt } from './utils/rank.utils.js';

interface CardRow {
  id: string;
  number: number;
  type: IssueCard['type'];
  title: string;
  priority: IssueCard['priority'];
  assignee_id: string | null;
  assignee_name: string | null;
  labels: string[];
  story_points: number | null;
  due_date: string | null;
  due_time: string | null;
  cover: string | null;
  column_id: string;
  rank: number;
  category: string;
  resolved_at: Date | null;
  cl_total: number;
  cl_done: number;
  comments: number;
  parent_number: number | null;
  parent_title: string | null;
  parent_type: string | null;
  child_count: number;
  child_done: number;
}

/** A descendant of an issue (child, grandchild) with its time. */
interface DescendantRow {
  id: string;
  parent_id: string;
  depth: number;
  number: number;
  title: string;
  type: IssueView['type'];
  priority: IssueView['priority'];
  story_points: number | null;
  estimate_minutes: number | null;
  remaining_minutes: number | null;
  assignee_id: string | null;
  assignee_name: string | null;
  status: string;
  category: ColumnCategory;
  spent: number;
}

const CARD_SELECT = `
  SELECT i.id, i.number, i.type, i.title, i.priority, i.assignee_id, a.full_name AS assignee_name, i.labels,
         i.story_points, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.due_time, i.cover, i.column_id, i.rank,
         c.category,
         i.resolved_at,
         (SELECT count(*)::int FROM checklist_items ci WHERE ci.issue_id = i.id) AS cl_total,
         (SELECT count(*)::int FROM checklist_items ci WHERE ci.issue_id = i.id AND ci.done) AS cl_done,
         (SELECT count(*)::int FROM issue_comments ic WHERE ic.issue_id = i.id) AS comments,
         par.number AS parent_number, par.title AS parent_title, par.type AS parent_type,
         (SELECT count(*)::int FROM issues ch WHERE ch.parent_id = i.id) AS child_count,
         (SELECT count(*)::int FROM issues ch JOIN board_columns cc ON cc.id = ch.column_id
           WHERE ch.parent_id = i.id AND cc.category = 'done') AS child_done
    FROM issues i
    JOIN board_columns c ON c.id = i.column_id
    LEFT JOIN accounts a ON a.id = i.assignee_id
    LEFT JOIN issues par ON par.id = i.parent_id`;

/** The labels of the fields in the history, as the card names them. */
const FIELD_NAMES: Record<string, keyof Issue> = {
  title: 'title',
  type: 'type',
  priority: 'priority',
  assigneeId: 'assigneeId',
  description: 'description',
  labels: 'labels',
  storyPoints: 'storyPoints',
  dueDate: 'dueDate',
  dueTime: 'dueTime',
  startDate: 'startDate',
  startTime: 'startTime',
  estimateMinutes: 'estimateMinutes',
  remainingMinutes: 'remainingMinutes',
  cover: 'cover',
  parentKey: 'parentId',
};

/** Issues: the board, the card, comments, the checklist and the history — inside the legal entity of the user. */
@Injectable()
export class IssuesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(Issue) private readonly issues: Repository<Issue>,
    @InjectRepository(BoardColumn) private readonly columns: Repository<BoardColumn>,
    @InjectRepository(IssueComment) private readonly comments: Repository<IssueComment>,
    @InjectRepository(ChecklistItem) private readonly checklist: Repository<ChecklistItem>,
    @InjectRepository(IssueEvent) private readonly events: Repository<IssueEvent>,
    @InjectRepository(IssueWorklog) private readonly worklogs: Repository<IssueWorklog>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly access: AccessService,
    private readonly projects: ProjectsService,
    private readonly audit: AuditService,
  ) {}

  private cardOf(r: CardRow, projectKey: string): IssueCard {
    return {
      id: r.id,
      key: issueKey(projectKey, r.number),
      number: r.number,
      type: r.type,
      title: r.title,
      priority: r.priority,
      assignee: r.assignee_id && r.assignee_name ? { id: r.assignee_id, fullName: r.assignee_name } : null,
      labels: r.labels ?? [],
      storyPoints: r.story_points,
      dueDate: r.due_date,
      dueTime: r.due_time,
      cover: r.cover,
      checklist: { done: r.cl_done, total: r.cl_total },
      comments: r.comments,
      epic:
        r.parent_number !== null && r.parent_type === 'epic'
          ? { key: issueKey(projectKey, r.parent_number), title: r.parent_title ?? '' }
          : null,
      columnId: r.column_id,
      rank: Number(r.rank),
      parentKey: r.parent_number !== null ? issueKey(projectKey, r.parent_number) : null,
      childCount: r.child_count ?? 0,
      childDone: r.child_done ?? 0,
    };
  }

  async board(user: ProjectsUser, key: string, q?: string): Promise<BoardView> {
    const project = await this.projects.view(user, key);
    const reached = await this.access.project(user, key);
    const params: unknown[] = [project.id, DONE_VISIBLE_DAYS];
    let filter = '';
    const text = q?.trim();
    if (text) {
      params.push(`%${text.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%`, text.toUpperCase());
      filter = `AND (i.title ILIKE $3 OR ($4 ~ '^[A-ZА-ЯІЇЄҐ0-9]+-\\d+$' AND $4 = p.key || '-' || i.number))`;
    }
    const rows: CardRow[] = await this.db.query(
      `${CARD_SELECT}
        JOIN projects p ON p.id = i.project_id
       WHERE i.project_id = $1 ${filter}
         AND (c.category <> 'done' OR i.resolved_at IS NULL OR i.resolved_at > now() - make_interval(days => $2))
       ORDER BY i.rank`,
      params,
    );
    const hidden: { column_id: string; count: number }[] = await this.db.query(
      `SELECT i.column_id, count(*)::int AS count FROM issues i JOIN board_columns c ON c.id = i.column_id
        WHERE i.project_id = $1 AND c.category = 'done' AND i.resolved_at <= now() - make_interval(days => $2)
        GROUP BY i.column_id`,
      [project.id, DONE_VISIBLE_DAYS],
    );
    const [people, epics] = await Promise.all([
      this.projects.assignables(user, reached),
      this.issues.find({
        where: { projectId: project.id, type: 'epic' },
        order: { number: 'ASC' },
        select: { id: true, number: true, title: true },
      }),
    ]);
    return {
      project,
      columns: project.columns.map((c) => ({
        ...c,
        cards: rows
          .filter((r) => r.column_id === c.id)
          .slice(0, MAX_CARDS_PER_COLUMN)
          .map((r) => this.cardOf(r, project.key)),
        hidden: hidden.find((h) => h.column_id === c.id)?.count ?? 0,
      })),
      people: people.map((p) => ({ id: p.id, fullName: p.fullName })),
      epics: epics.map((e) => ({ id: e.id, key: issueKey(project.key, e.number), title: e.title })),
    };
  }

  /** The issue named by its key, in a project of the legal entity of the user. */
  private async find(user: ProjectsUser, ref: string): Promise<{ issue: Issue; project: ReachedProject }> {
    const parsed = parseIssueRef(ref);
    if (!parsed) throw new NotFoundException('Задачу не знайдено');
    const project = await this.access.project(user, parsed.key).catch(() => {
      throw new NotFoundException('Задачу не знайдено');
    });
    const issue = await this.issues.findOneBy({ projectId: project.id, number: parsed.number });
    if (!issue) throw new NotFoundException('Задачу не знайдено');
    return { issue, project };
  }

  private async columnOf(projectId: string, id: string | undefined): Promise<BoardColumn> {
    const column = id
      ? await this.columns.findOneBy({ id, projectId })
      : await this.columns.findOne({ where: { projectId }, order: { position: 'ASC' } });
    if (!column) throw new BadRequestException('Такої колонки немає на дошці проєкту');
    return column;
  }

  /** The epic of a story, the issue of a subtask: in the same project, of a fitting type. */
  private async parentOf(project: Project, type: Issue['type'], parentKey: string | null | undefined) {
    if (!parentKey) return null;
    const ref = parseIssueRef(parentKey);
    const parent =
      ref && ref.key === project.key
        ? await this.issues.findOneBy({ projectId: project.id, number: ref.number })
        : null;
    if (!parent) throw new BadRequestException('Батьківську задачу не знайдено в цьому проєкті');
    if (type !== 'epic' && type !== 'subtask' && parent.type === 'epic') return parent;
    if (type === 'subtask' && parent.type !== 'subtask' && parent.type !== 'epic') return parent;
    // the words of the company: «Епік» for IT, «Робота» for an audit firm…
    const [row] = (await this.db.query(`SELECT industry FROM legal_entities WHERE id = $1`, [
      project.legalEntityId,
    ])) as { industry: string | null }[];
    const t = vocabularyOf(row?.industry).types;
    if (type === 'epic') throw new BadRequestException(`«${t.epic}» не може мати батьківської картки`);
    if (type === 'subtask') {
      throw new BadRequestException(`«${t.subtask}» належить до «${t.story}», «${t.task}» або «${t.bug}»`);
    }
    throw new BadRequestException(`«${t.story}», «${t.task}» чи «${t.bug}» належить до «${t.epic}»`);
  }

  private async event(
    m: EntityManager | null,
    issueId: string,
    actorId: string,
    kind: string,
    field: string | null = null,
    from: unknown = null,
    to: unknown = null,
  ) {
    const secret = !!field && SECRET_FIELDS.has(field);
    await (m ?? this.db.manager).getRepository(IssueEvent).insert({
      issueId,
      actorId,
      kind,
      field,
      fromValue: secret ? null : historyValue(from),
      toValue: secret ? null : historyValue(to),
    });
  }

  async create(user: ProjectsUser, key: string, dto: CreateIssueDto, ip: string | null): Promise<IssueView> {
    const project = await this.access.project(user, key);
    this.access.assertWork(project);
    const column = await this.columnOf(project.id, dto.columnId);
    await this.projects.assertAssignee(user, project, dto.assigneeId);
    const type = dto.type ?? 'task';
    assertSpan(dto.startDate, dto.dueDate);
    const parent = await this.parentOf(project, type, dto.parentKey);
    const number = await this.db.transaction(async (m) => {
      const [[{ issue_seq: seq }]] = (await m.query(
        `UPDATE projects SET issue_seq = issue_seq + 1, updated_at = now() WHERE id = $1 RETURNING issue_seq`,
        [project.id],
      )) as [{ issue_seq: number }[], number];
      const [{ edge }] = await m.query(
        `SELECT ${dto.top ? 'min' : 'max'}(rank) AS edge FROM issues WHERE column_id = $1`,
        [column.id],
      );
      const rank = edge === null ? RANK_STEP : Number(edge) + (dto.top ? -RANK_STEP : RANK_STEP);
      const saved = await m.getRepository(Issue).save(
        m.getRepository(Issue).create({
          projectId: project.id,
          legalEntityId: project.legalEntityId,
          number: seq,
          type,
          title: dto.title,
          description: dto.description?.trim() || null,
          columnId: column.id,
          rank,
          priority: dto.priority ?? 'medium',
          assigneeId: dto.assigneeId ?? null,
          reporterId: user.id,
          parentId: parent?.id ?? null,
          labels: normalizeLabels(dto.labels),
          storyPoints: dto.storyPoints ?? null,
          dueDate: dto.dueDate ?? null,
          dueTime: dto.dueDate ? (dto.dueTime ?? null) : null,
          startDate: dto.startDate ?? null,
          startTime: dto.startDate ? (dto.startTime ?? null) : null,
          estimateMinutes: dto.estimateMinutes ?? null,
          resolvedAt: column.category === 'done' ? new Date() : null,
        }),
      );
      await this.event(m, saved.id, user.id, 'created', null, null, column.name);
      await m.query(
        `INSERT INTO issue_watchers (issue_id, account_id) SELECT $1, id FROM unnest($2::uuid[]) AS t(id)
         ON CONFLICT DO NOTHING`,
        [saved.id, [...new Set([user.id, dto.assigneeId].filter((id): id is string => !!id))]],
      );
      return seq;
    });
    const ref = issueKey(project.key, number);
    const { issue } = await this.find(user, ref);
    await this.audit.record(user, 'CREATE', 'issue', issue.id, ['title', 'type'], ip);
    return this.view(user, ref);
  }

  async view(user: ProjectsUser, ref: string): Promise<IssueView> {
    const { issue, project } = await this.find(user, ref);
    const [rows, columns, reporter, parent, children, comments, items, history, epics, assignees, watchers] =
      await Promise.all([
        this.db.query(`${CARD_SELECT} WHERE i.id = $1`, [issue.id]) as Promise<CardRow[]>,
        this.projects.columnsOf(project.id),
        issue.reporterId ? this.accounts.findOneBy({ id: issue.reporterId }) : null,
        issue.parentId ? this.issues.findOneBy({ id: issue.parentId }) : null,
        this.descendants(issue.id),
        this.comments.find({ where: { issueId: issue.id }, order: { createdAt: 'ASC' } }),
        this.checklist.find({ where: { issueId: issue.id }, order: { position: 'ASC' } }),
        this.events.find({ where: { issueId: issue.id }, order: { at: 'DESC' }, take: 100 }),
        this.issues.find({
          where: { projectId: project.id, type: 'epic' },
          order: { number: 'ASC' },
          select: { number: true, title: true },
        }),
        this.projects.assignables(user, project),
        this.db.query(
          `SELECT a.id, a.full_name FROM issue_watchers w JOIN accounts a ON a.id = w.account_id
          WHERE w.issue_id = $1 AND w.watching AND a.is_active ORDER BY a.full_name`,
          [issue.id],
        ) as Promise<{ id: string; full_name: string }[]>,
      ]);
    const ids = [...new Set([...comments.map((c) => c.authorId), ...history.map((e) => e.actorId)])].filter(
      (id): id is string => !!id,
    );
    const people = new Map(
      (ids.length ? await this.accounts.findBy({ id: In(ids) }) : []).map((a) => [a.id, personOf(a)]),
    );
    const who = (id: string | null): PersonRef | null => (id ? (people.get(id) ?? null) : null);
    const card = this.cardOf(rows[0]!, project.key);
    const column = columns.find((c) => c.id === issue.columnId)!;
    const grandparent = parent?.parentId ? await this.issues.findOneBy({ id: parent.parentId }) : null;
    const spent = await this.spentOn([issue.id]);
    const ref3 = (i: Issue | null) =>
      i ? { key: issueKey(project.key, i.number), title: i.title, type: i.type } : null;
    return {
      ...card,
      description: issue.description ?? '',
      reporter: personOf(reporter),
      parent: ref3(parent),
      grandparent: ref3(grandparent),
      children: this.childrenOf(issue.id, children, project.key),
      startDate: issue.startDate,
      startTime: issue.startTime,
      estimateMinutes: issue.estimateMinutes,
      remainingMinutes: issue.remainingMinutes,
      tracking: this.trackingOf(issue, spent.get(issue.id) ?? 0, children),
      column: {
        id: column.id,
        name: column.name,
        category: column.category,
        position: column.position,
        wipLimit: column.wipLimit,
      },
      project: {
        key: project.key,
        name: project.name,
        type: project.type,
        color: project.color,
        archived: !!project.archivedAt,
      },
      columns: columns.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        position: c.position,
        wipLimit: c.wipLimit,
      })),
      commentList: comments.map((c) => this.commentView(c, user, who(c.authorId))),
      checklistItems: items.map((i) => this.itemView(i)),
      history: history.map((e) => ({
        id: e.id,
        actor: who(e.actorId),
        kind: e.kind,
        field: e.field,
        from: e.fromValue,
        to: e.toValue,
        at: e.at.toISOString(),
      })),
      epics: epics.map((e) => ({ key: issueKey(project.key, e.number), title: e.title })),
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      resolvedAt: issue.resolvedAt?.toISOString() ?? null,
      canDelete: issue.reporterId === user.id || this.access.canManage(user, project),
      canEdit: !project.archivedAt && this.access.canEdit(project),
      assignees: assignees.map((a) => ({ id: a.id, fullName: a.fullName })),
      watchers: watchers.map((w) => ({ id: w.id, fullName: w.full_name })),
      watching: watchers.some((w) => w.id === user.id),
    };
  }

  /**
   * The people who get the letters about an issue from now on: its author and assignee, who commented. One who
   * turned the letters off for the issue («Не стежити») is not added back.
   */
  private async watch(issueId: string, ...accountIds: (string | null | undefined)[]) {
    const ids = [...new Set(accountIds.filter((id): id is string => !!id))];
    if (!ids.length) return;
    await this.db.query(
      `INSERT INTO issue_watchers (issue_id, account_id) SELECT $1, id FROM unnest($2::uuid[]) AS t(id)
       ON CONFLICT DO NOTHING`,
      [issueId, ids],
    );
  }

  /** «Стежу» / «Не стежу» on the page of an issue. */
  async setWatching(user: ProjectsUser, ref: string, watching: boolean): Promise<{ watching: boolean }> {
    const { issue } = await this.find(user, ref);
    await this.db.query(
      `INSERT INTO issue_watchers (issue_id, account_id, watching) VALUES ($1, $2, $3)
       ON CONFLICT (issue_id, account_id) DO UPDATE SET watching = EXCLUDED.watching`,
      [issue.id, user.id, watching],
    );
    return { watching };
  }

  private commentView(c: IssueComment, user: ProjectsUser, author: PersonRef | null): CommentView {
    return {
      id: c.id,
      author,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
      editedAt: c.editedAt?.toISOString() ?? null,
      mine: c.authorId === user.id,
    };
  }

  private itemView(i: ChecklistItem): ChecklistItemView {
    return { id: i.id, text: i.text, done: i.done, position: i.position };
  }

  /** How a value reads in the history: the name of a person, the key of an issue. */
  private async shown(field: string, value: unknown, project: Project): Promise<unknown> {
    if (value === null || value === undefined) return null;
    const id = value as string;
    if (field === 'assigneeId') return (await this.accounts.findOneBy({ id }))?.fullName ?? null;
    if (field === 'estimateMinutes' || field === 'remainingMinutes') return formatMinutes(value as number);
    if (field === 'parentKey') {
      const parent = await this.issues.findOneBy({ id });
      return parent ? issueKey(project.key, parent.number) : null;
    }
    return value;
  }

  async update(user: ProjectsUser, ref: string, dto: UpdateIssueDto, ip: string | null): Promise<IssueView> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    if (dto.assigneeId !== undefined) await this.projects.assertAssignee(user, project, dto.assigneeId);
    const type = dto.type ?? issue.type;
    const next: Partial<Issue> = {};
    if (dto.title !== undefined) next.title = dto.title;
    if (dto.type !== undefined) next.type = dto.type;
    if (dto.priority !== undefined) next.priority = dto.priority;
    if (dto.assigneeId !== undefined) next.assigneeId = dto.assigneeId;
    if (dto.description !== undefined) next.description = dto.description?.trim() || null;
    if (dto.labels !== undefined) next.labels = normalizeLabels(dto.labels);
    if (dto.storyPoints !== undefined) next.storyPoints = dto.storyPoints;
    if (dto.dueDate !== undefined) next.dueDate = dto.dueDate;
    if (dto.dueTime !== undefined) next.dueTime = dto.dueTime;
    if (dto.dueDate === null) next.dueTime = null;
    if (dto.startDate !== undefined) next.startDate = dto.startDate;
    if (dto.startTime !== undefined) next.startTime = dto.startTime;
    if (dto.startDate === null) next.startTime = null;
    if (dto.estimateMinutes !== undefined) next.estimateMinutes = dto.estimateMinutes;
    if (dto.remainingMinutes !== undefined) next.remainingMinutes = dto.remainingMinutes;
    assertSpan(
      next.startDate !== undefined ? next.startDate : issue.startDate,
      next.dueDate !== undefined ? next.dueDate : issue.dueDate,
    );
    if (dto.cover !== undefined) next.cover = dto.cover?.toLowerCase() ?? null;
    if (dto.parentKey !== undefined) {
      const parent = await this.parentOf(project, type, dto.parentKey);
      if (parent?.id === issue.id) throw new BadRequestException('Задача не може бути батьківською сама собі');
      next.parentId = parent?.id ?? null;
    } else if (dto.type !== undefined && issue.parentId) {
      // the old parent must still fit the new type
      const parent = await this.issues.findOneBy({ id: issue.parentId });
      if (parent) await this.parentOf(project, type, issueKey(project.key, parent.number));
    }
    const changed = Object.entries(FIELD_NAMES).filter(([, column]) => {
      if (!(column in next)) return false;
      const before = issue[column];
      const after = next[column];
      return JSON.stringify(before ?? null) !== JSON.stringify(after ?? null);
    });
    if (changed.length) {
      await this.db.transaction(async (m) => {
        await m.getRepository(Issue).update(issue.id, next);
        if (next.assigneeId) {
          await m.query(`INSERT INTO issue_watchers (issue_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
            issue.id,
            next.assigneeId,
          ]);
        }
        for (const [field, column] of changed) {
          await this.event(
            m,
            issue.id,
            user.id,
            'field',
            field,
            await this.shown(field, issue[column], project),
            await this.shown(field, next[column], project),
          );
        }
      });
      await this.audit.record(
        user,
        'UPDATE',
        'issue',
        issue.id,
        changed.map(([f]) => f),
        ip,
      );
    }
    return this.view(user, ref);
  }

  async move(user: ProjectsUser, ref: string, dto: MoveIssueDto): Promise<IssueCard> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const target = await this.columnOf(project.id, dto.columnId);
    const from = target.id === issue.columnId ? target : await this.columnOf(project.id, issue.columnId);
    await this.db.transaction(async (m) => {
      const repo = m.getRepository(Issue);
      const load = async () =>
        (
          await repo.find({ where: { columnId: target.id }, order: { rank: 'ASC' }, select: { id: true, rank: true } })
        ).filter((i) => i.id !== issue.id);
      let others = await load();
      if (
        needsRenumber(
          others.map((o) => Number(o.rank)),
          dto.index,
        )
      ) {
        for (const [i, o] of others.entries()) await repo.update(o.id, { rank: (i + 1) * RANK_STEP });
        others = await load();
      }
      const rank = rankAt(
        others.map((o) => Number(o.rank)),
        dto.index,
      );
      const resolvedAt = target.category === 'done' ? (from.category === 'done' ? issue.resolvedAt : new Date()) : null;
      await repo.update(issue.id, { columnId: target.id, rank, resolvedAt });
      if (target.id !== from.id) await this.event(m, issue.id, user.id, 'moved', 'status', from.name, target.name);
    });
    const [row] = (await this.db.query(`${CARD_SELECT} WHERE i.id = $1`, [issue.id])) as CardRow[];
    return this.cardOf(row!, project.key);
  }

  async remove(user: ProjectsUser, ref: string, ip: string | null): Promise<void> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    if (issue.reporterId !== user.id && !this.access.canManage(user, project)) {
      throw new ForbiddenException('Видалити задачу може її автор або керівник проєкту');
    }
    await this.issues.delete(issue.id);
    await this.audit.record(user, 'DELETE', 'issue', issue.id, ['title'], ip);
  }

  private touch(issueId: string) {
    return this.issues.update(issueId, { updatedAt: new Date() });
  }

  async addComment(user: ProjectsUser, ref: string, dto: CommentDto): Promise<CommentView> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertOpen(project);
    const saved = await this.comments.save(
      this.comments.create({ issueId: issue.id, authorId: user.id, body: dto.body }),
    );
    await this.event(null, issue.id, user.id, 'comment');
    await this.watch(issue.id, user.id);
    await this.touch(issue.id);
    return this.commentView(saved, user, { id: user.id, fullName: user.fullName });
  }

  private async comment(issueId: string, id: string): Promise<IssueComment> {
    const comment = await this.comments.findOneBy({ id, issueId });
    if (!comment) throw new NotFoundException('Коментар не знайдено');
    return comment;
  }

  async editComment(user: ProjectsUser, ref: string, id: string, dto: CommentDto): Promise<CommentView> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertOpen(project);
    const comment = await this.comment(issue.id, id);
    if (comment.authorId !== user.id) throw new ForbiddenException('Змінити коментар може лише його автор');
    comment.body = dto.body;
    comment.editedAt = new Date();
    await this.comments.save(comment);
    return this.commentView(comment, user, { id: user.id, fullName: user.fullName });
  }

  async removeComment(user: ProjectsUser, ref: string, id: string): Promise<void> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertOpen(project);
    const comment = await this.comment(issue.id, id);
    if (comment.authorId !== user.id && !this.access.canManage(user, project)) {
      throw new ForbiddenException('Видалити коментар може його автор або керівник проєкту');
    }
    await this.comments.delete(comment.id);
  }

  private async items(issueId: string): Promise<ChecklistItemView[]> {
    return (await this.checklist.find({ where: { issueId }, order: { position: 'ASC' } })).map((i) => this.itemView(i));
  }

  async addItem(user: ProjectsUser, ref: string, dto: ChecklistItemDto): Promise<ChecklistItemView[]> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const count = await this.checklist.countBy({ issueId: issue.id });
    if (count >= 100) throw new BadRequestException('Не більше 100 пунктів у чек-листі');
    const [{ last }] = await this.db.query(`SELECT max(position) AS last FROM checklist_items WHERE issue_id = $1`, [
      issue.id,
    ]);
    await this.checklist.insert({ issueId: issue.id, text: dto.text, position: (last ?? -1) + 1 });
    await this.event(null, issue.id, user.id, 'checklist', null, null, dto.text);
    await this.touch(issue.id);
    return this.items(issue.id);
  }

  async updateItem(
    user: ProjectsUser,
    ref: string,
    id: string,
    dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItemView[]> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const item = await this.checklist.findOneBy({ id, issueId: issue.id });
    if (!item) throw new NotFoundException('Пункт не знайдено');
    const changes: Partial<ChecklistItem> = {};
    if (dto.text !== undefined) changes.text = dto.text;
    if (dto.done !== undefined) changes.done = dto.done;
    if (Object.keys(changes).length) {
      await this.checklist.update(item.id, changes);
      if (dto.done !== undefined && dto.done !== item.done) {
        await this.event(
          null,
          issue.id,
          user.id,
          'checklist',
          dto.done ? 'done' : 'undone',
          null,
          changes.text ?? item.text,
        );
      }
      await this.touch(issue.id);
    }
    return this.items(issue.id);
  }

  async removeItem(user: ProjectsUser, ref: string, id: string): Promise<ChecklistItemView[]> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const result = await this.checklist.delete({ id, issueId: issue.id });
    if (!result.affected) throw new NotFoundException('Пункт не знайдено');
    await this.touch(issue.id);
    return this.items(issue.id);
  }

  // ── time: the estimate, the work log, the child issues ─────────────────────

  /** The children and grandchildren of an issue (an epic → stories → subtasks) with their time. */
  private descendants(issueId: string): Promise<DescendantRow[]> {
    return this.db.query(
      `WITH RECURSIVE d AS (
         SELECT id, parent_id, 1 AS depth FROM issues WHERE parent_id = $1
         UNION ALL
         SELECT i.id, i.parent_id, d.depth + 1 FROM issues i JOIN d ON i.parent_id = d.id WHERE d.depth < 3)
       SELECT d.id, d.parent_id, d.depth, i.number, i.title, i.type, i.priority, i.story_points, i.estimate_minutes,
              i.remaining_minutes, i.assignee_id, a.full_name AS assignee_name, c.name AS status, c.category,
              (SELECT coalesce(sum(w.minutes), 0)::int FROM issue_worklogs w WHERE w.issue_id = d.id) AS spent
         FROM d JOIN issues i ON i.id = d.id
         JOIN board_columns c ON c.id = i.column_id
         LEFT JOIN accounts a ON a.id = i.assignee_id
        ORDER BY i.number`,
      [issueId],
    );
  }

  /** The minutes logged on each of the issues. */
  private async spentOn(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows: { issue_id: string; spent: number }[] = await this.db.query(
      `SELECT issue_id, sum(minutes)::int AS spent FROM issue_worklogs WHERE issue_id = ANY($1) GROUP BY issue_id`,
      [ids],
    );
    return new Map(rows.map((r) => [r.issue_id, r.spent]));
  }

  private figuresOf(r: DescendantRow): TimeFigures {
    return {
      estimate: r.estimate_minutes,
      spent: r.spent,
      remaining: remainingOf(r.estimate_minutes, r.spent, r.remaining_minutes),
    };
  }

  /** The direct children with their own time plus that of their subtasks. */
  private childrenOf(issueId: string, rows: DescendantRow[], projectKey: string): ChildIssue[] {
    return rows
      .filter((r) => r.parent_id === issueId)
      .map((r) => ({
        key: issueKey(projectKey, r.number),
        title: r.title,
        type: r.type,
        done: r.category === 'done',
        status: r.status,
        category: r.category,
        priority: r.priority,
        assignee: r.assignee_id && r.assignee_name ? { id: r.assignee_id, fullName: r.assignee_name } : null,
        storyPoints: r.story_points,
        time: sumFigures([
          this.figuresOf(r),
          ...rows.filter((x) => x.parent_id === r.id).map((x) => this.figuresOf(x)),
        ]),
      }));
  }

  private trackingOf(issue: Issue, spent: number, rows: DescendantRow[]): TimeTracking {
    const own: TimeFigures = {
      estimate: issue.estimateMinutes,
      spent,
      remaining: remainingOf(issue.estimateMinutes, spent, issue.remainingMinutes),
    };
    const children = sumFigures(rows.map((r) => this.figuresOf(r)));
    return { own, children, total: sumFigures([own, children]) };
  }

  private async timeOf(issue: Issue): Promise<TimeTracking> {
    const [rows, spent] = await Promise.all([this.descendants(issue.id), this.spentOn([issue.id])]);
    return this.trackingOf(issue, spent.get(issue.id) ?? 0, rows);
  }

  /** The work log of an issue (with that of its child issues — `children`), the newest first. */
  async worklogList(user: ProjectsUser, ref: string, children = false): Promise<WorklogsView> {
    const { issue, project } = await this.find(user, ref);
    const ids = [issue.id, ...(children ? (await this.descendants(issue.id)).map((r) => r.id) : [])];
    const rows: {
      id: string;
      issue_number: number;
      issue_title: string;
      author_id: string | null;
      author_name: string | null;
      day: string;
      hm: string;
      minutes: number;
      created_at: Date;
    }[] = await this.db.query(
      `SELECT w.id, i.number AS issue_number, i.title AS issue_title, w.author_id, a.full_name AS author_name,
              to_char(w.started_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day,
              to_char(w.started_at AT TIME ZONE 'Europe/Kyiv', 'HH24:MI') AS hm, w.minutes, w.created_at
         FROM issue_worklogs w JOIN issues i ON i.id = w.issue_id LEFT JOIN accounts a ON a.id = w.author_id
        WHERE w.issue_id = ANY($1) ORDER BY w.started_at DESC LIMIT 500`,
      [ids],
    );
    // the comments are encrypted — through the entity
    const comments = new Map(
      (rows.length ? await this.worklogs.findBy({ id: In(rows.map((r) => r.id)) }) : []).map((w) => [w.id, w.comment]),
    );
    const manage = this.access.canManage(user, project);
    const items: WorklogView[] = rows.map((r) => ({
      id: r.id,
      issueKey: issueKey(project.key, r.issue_number),
      issueTitle: r.issue_title,
      author: r.author_id && r.author_name ? { id: r.author_id, fullName: r.author_name } : null,
      date: r.day,
      time: r.hm,
      minutes: r.minutes,
      comment: comments.get(r.id) ?? '',
      canEdit: !project.archivedAt && (manage || (r.author_id === user.id && editableSince(r.created_at))),
      createdAt: new Date(r.created_at).toISOString(),
    }));
    return { items, tracking: await this.timeOf(issue) };
  }

  /** «Записати час». The remaining time goes down by the time logged — unless it is given. */
  async addWorklog(user: ProjectsUser, ref: string, dto: CreateWorklogDto): Promise<WorklogsView> {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const startedAt = await this.kyivMoment(dto.date, dto.time);
    if (startedAt.getTime() > Date.now() + 86_400_000) {
      throw new BadRequestException('Час не можна записати на майбутнє');
    }
    await this.db.transaction(async (m) => {
      const repo = m.getRepository(IssueWorklog);
      await repo.save(
        repo.create({
          issueId: issue.id,
          authorId: user.id,
          startedAt,
          minutes: dto.minutes,
          comment: dto.comment || null,
        }),
      );
      const remaining =
        dto.remainingMinutes !== undefined
          ? dto.remainingMinutes
          : issue.remainingMinutes !== null
            ? Math.max(0, issue.remainingMinutes - dto.minutes)
            : null;
      await m.getRepository(Issue).update(issue.id, { remainingMinutes: remaining, updatedAt: new Date() });
      await this.event(m, issue.id, user.id, 'worklog', null, null, formatMinutes(dto.minutes));
    });
    return this.worklogList(user, ref, true);
  }

  private async worklog(user: ProjectsUser, ref: string, id: string) {
    const { issue, project } = await this.find(user, ref);
    this.access.assertWork(project);
    const ids = [issue.id, ...(await this.descendants(issue.id)).map((r) => r.id)];
    const log = await this.worklogs.findOneBy({ id });
    if (!log || !ids.includes(log.issueId)) throw new NotFoundException('Запис часу не знайдено');
    const own = log.authorId === user.id && editableSince(log.createdAt);
    if (!own && !this.access.canManage(user, project)) {
      throw new ForbiddenException('Змінити запис може його автор (30 днів) або керівник проєкту');
    }
    return log;
  }

  async updateWorklog(user: ProjectsUser, ref: string, id: string, dto: UpdateWorklogDto): Promise<WorklogsView> {
    const log = await this.worklog(user, ref, id);
    const changes: Partial<IssueWorklog> = {};
    if (dto.minutes !== undefined) changes.minutes = dto.minutes;
    if (dto.comment !== undefined) changes.comment = dto.comment || null;
    if (dto.date !== undefined || dto.time !== undefined) {
      const [day, hm] = (
        (await this.db.query(
          `SELECT to_char($1::timestamptz AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day,
                  to_char($1::timestamptz AT TIME ZONE 'Europe/Kyiv', 'HH24:MI') AS hm`,
          [log.startedAt],
        )) as { day: string; hm: string }[]
      ).map((r) => [r.day, r.hm])[0]!;
      changes.startedAt = await this.kyivMoment(dto.date ?? day!, dto.time ?? hm!);
    }
    if (Object.keys(changes).length) await this.worklogs.save(Object.assign(log, changes));
    return this.worklogList(user, ref, true);
  }

  async removeWorklog(user: ProjectsUser, ref: string, id: string): Promise<WorklogsView> {
    const log = await this.worklog(user, ref, id);
    await this.worklogs.delete(log.id);
    return this.worklogList(user, ref, true);
  }

  /** «2026-11-24», «10:00» in Kyiv → the moment. */
  private async kyivMoment(date: string, time: string): Promise<Date> {
    const [{ at }] = (await this.db.query(`SELECT ($1::date + $2::time) AT TIME ZONE 'Europe/Kyiv' AS at`, [
      date,
      time,
    ])) as { at: Date }[];
    return new Date(at);
  }
}

/** A record of time is the author's to change for 30 days. */
const editableSince = (createdAt: Date) => Date.now() - new Date(createdAt).getTime() < 30 * 86_400_000;

/** The sums of several figures; an estimate (a remainder) is null only when none of them has one. */
export function sumFigures(list: readonly TimeFigures[]): TimeFigures {
  const sum = (pick: (f: TimeFigures) => number | null) => {
    const values = list.map(pick).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  return {
    estimate: sum((f) => f.estimate),
    spent: list.reduce((a, f) => a + f.spent, 0),
    remaining: sum((f) => f.remaining),
  };
}

/** The start cannot be after the due date. */
function assertSpan(start: string | null | undefined, due: string | null | undefined) {
  if (start && due && start > due) throw new BadRequestException('Початок не може бути пізніше за термін');
}
