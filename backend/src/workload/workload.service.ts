import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { issueKey } from '../issues/utils/issue.utils.js';
import { daysBetween, loadByDay, mondayOf, progressOf, remainingOf } from '../issues/utils/time.utils.js';
import { kyivDate } from '../notifications/utils/notify.utils.js';
import { AccessService } from '../projects/access.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type {
  ColumnCategory,
  GanttIssue,
  GanttProject,
  IssueType,
  ProjectListItem,
  WorkloadPerson,
  WorkloadView,
} from '../shared/interfaces/project.interface.js';
import type { PersonReport, PersonReportIssue, ReportPerson } from '../shared/interfaces/report.interface.js';
import { vocabularyOf } from '../projects/industry.constants.js';
import { personReportPdf } from './utils/report-pdf.utils.js';
import { xlsx } from './utils/xlsx.utils.js';
import type { PeopleReportDto, WorkloadQueryDto } from './workload.dto.js';

interface IssueRow {
  id: string;
  project_id: string;
  number: number;
  parent_number: number | null;
  type: IssueType;
  title: string;
  assignee_id: string | null;
  assignee_name: string | null;
  status: string;
  category: ColumnCategory;
  story_points: number | null;
  estimate_minutes: number | null;
  remaining_minutes: number | null;
  start_date: string | null;
  start_time: string | null;
  due_date: string | null;
  due_time: string | null;
  created: string;
  resolved: string | null;
  spent: number;
}

/** The longest period of the chart and of the report. */
const MAX_DAYS = 400;
const WEEKS_SHOWN = 12;
const shift = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const ua = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/**
 * «Завантаження»: the Gantt chart of the projects (project → epic → story / task / bug → subtask) and the load of
 * the people by day; its export to .xlsx; the PDF «дашборд працівника». Only the projects the person sees.
 */
@Injectable()
export class WorkloadService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: AccessService,
    private readonly projects: ProjectsService,
    private readonly audit: AuditService,
  ) {}

  private period(query: { from?: string; to?: string }, today: string) {
    const from = query.from ?? shift(mondayOf(today), -21);
    const to = query.to ?? shift(from, WEEKS_SHOWN * 7 - 1);
    if (to < from) throw new BadRequestException('Кінець періоду раніше за початок');
    if (daysBetween(from, to).length > MAX_DAYS) throw new BadRequestException(`Період — не більше ${MAX_DAYS} днів`);
    return { from, to };
  }

  /** The open projects the person sees, optionally only the named ones. */
  private async visible(user: ProjectsUser, keys?: string[]): Promise<ProjectListItem[]> {
    const all = (await this.projects.list(user)).filter((p) => !p.archived);
    return keys?.length ? all.filter((p) => keys.includes(p.key)) : all;
  }

  private issuesOf(projectIds: string[]): Promise<IssueRow[]> {
    if (!projectIds.length) return Promise.resolve([]);
    return this.db.query(
      `SELECT i.id, i.project_id, i.number, par.number AS parent_number, i.type, i.title, i.assignee_id,
              a.full_name AS assignee_name, c.name AS status, c.category, i.story_points, i.estimate_minutes,
              i.remaining_minutes, to_char(i.start_date, 'YYYY-MM-DD') AS start_date, i.start_time,
              to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.due_time,
              to_char(i.created_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS created,
              to_char(i.resolved_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS resolved,
              (SELECT coalesce(sum(w.minutes), 0)::int FROM issue_worklogs w WHERE w.issue_id = i.id) AS spent
         FROM issues i
         JOIN board_columns c ON c.id = i.column_id
         LEFT JOIN issues par ON par.id = i.parent_id
         LEFT JOIN accounts a ON a.id = i.assignee_id
        WHERE i.project_id = ANY($1)
        ORDER BY i.number`,
      [projectIds],
    );
  }

  private ganttIssue(r: IssueRow, key: string, deadline: string | null, today: string): GanttIssue {
    const done = r.category === 'done';
    const remaining = done ? 0 : remainingOf(r.estimate_minutes, r.spent, r.remaining_minutes);
    const end = r.due_date ?? deadline;
    return {
      key: issueKey(key, r.number),
      parentKey: r.parent_number !== null ? issueKey(key, r.parent_number) : null,
      type: r.type,
      title: r.title,
      assignee: r.assignee_id && r.assignee_name ? { id: r.assignee_id, fullName: r.assignee_name } : null,
      status: r.status,
      category: r.category,
      start: r.start_date ?? r.created,
      end: end && end < (r.start_date ?? r.created) ? (r.start_date ?? r.created) : end,
      startSet: !!r.start_date,
      endSet: !!r.due_date,
      startTime: r.start_time,
      dueTime: r.due_time,
      progress: progressOf(r.spent, remaining, done),
      storyPoints: r.story_points,
      time: { estimate: r.estimate_minutes, spent: r.spent, remaining },
      overdue: !done && !!r.due_date && r.due_date < today,
    };
  }

  async view(user: ProjectsUser, query: WorkloadQueryDto): Promise<WorkloadView> {
    const today = kyivDate(new Date());
    const { from, to } = this.period(query, today);
    const projects = await this.visible(user, query.projects);
    const rows = await this.issuesOf(projects.map((p) => p.id));
    const gantt: GanttProject[] = projects.map((p) => {
      const mine = rows.filter((r) => r.project_id === p.id);
      const issues = mine
        .map((r) => this.ganttIssue(r, p.key, p.deadlineDate, today))
        // what touches the period: started before its end and not finished before its start
        .filter((g) => g.start <= to && (g.end === null || g.end >= from || (g.category !== 'done' && g.overdue)));
      const starts = mine.map((r) => r.start_date ?? r.created);
      return {
        key: p.key,
        name: p.name,
        color: p.color,
        lead: p.lead,
        start: [...starts].sort()[0] ?? today,
        startTime: null,
        deadlineDate: p.deadlineDate,
        deadlineTime: p.deadlineTime,
        progress: p.progress,
        overdue: !!p.deadlineDate && p.deadlineDate < today && p.progress < 100,
        canEdit: p.canEdit,
        issues,
      };
    });
    const projectStart = (await this.db.query(
      `SELECT key, to_char(start_date, 'YYYY-MM-DD') AS start_date, start_time FROM projects WHERE id = ANY($1)`,
      [projects.map((p) => p.id)],
    )) as { key: string; start_date: string | null; start_time: string | null }[];
    for (const s of projectStart) {
      const g = gantt.find((x) => x.key === s.key);
      if (g && s.start_date) {
        g.start = s.start_date;
        g.startTime = s.start_time;
      }
    }
    return {
      from,
      to,
      today,
      projects: gantt,
      people: await this.people(user, rows, projects, from, to, today),
      canEditNorms: this.access.isManager(user),
    };
  }

  /** The load of the assignees by day (what is left, spread to the due dates) and what they logged in the period. */
  private async people(
    user: ProjectsUser,
    rows: IssueRow[],
    projects: ProjectListItem[],
    from: string,
    to: string,
    today: string,
  ): Promise<WorkloadPerson[]> {
    const deadline = new Map(projects.map((p) => [p.id, p.deadlineDate]));
    const logged: { author_id: string; day: string; minutes: number }[] = projects.length
      ? await this.db.query(
          `SELECT w.author_id, to_char(w.started_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day,
                  sum(w.minutes)::int AS minutes
             FROM issue_worklogs w JOIN issues i ON i.id = w.issue_id
            WHERE i.project_id = ANY($1) AND w.author_id IS NOT NULL
              AND (w.started_at AT TIME ZONE 'Europe/Kyiv')::date BETWEEN $2::date AND $3::date
            GROUP BY 1, 2`,
          [projects.map((p) => p.id), from, to],
        )
      : [];
    const ids = [...new Set([...rows.map((r) => r.assignee_id), ...logged.map((l) => l.author_id)])].filter(
      (id): id is string => !!id,
    );
    if (!ids.length) return [];
    const accounts: { id: string; full_name: string; week_hours: number }[] = await this.db.query(
      `SELECT id, full_name, week_hours FROM accounts WHERE id = ANY($1) AND legal_entity_id = $2 AND is_active
        ORDER BY full_name`,
      [ids, this.access.entityOf(user)],
    );
    return accounts.map((a) => {
      const load = loadByDay(
        rows
          .filter((r) => r.assignee_id === a.id && r.category !== 'done' && r.type !== 'epic')
          .map((r) => ({
            remaining: remainingOf(r.estimate_minutes, r.spent, r.remaining_minutes) ?? 0,
            start: r.start_date ?? r.created,
            due: r.due_date ?? deadline.get(r.project_id) ?? null,
          })),
        today,
      );
      const days: Record<string, number> = {};
      for (const [d, m] of load) if (d >= from && d <= to && m > 0) days[d] = m;
      const mine: Record<string, number> = {};
      for (const l of logged.filter((x) => x.author_id === a.id)) mine[l.day] = l.minutes;
      return { id: a.id, fullName: a.full_name, weekHours: a.week_hours, days, logged: mine };
    });
  }

  /** The norm of a person: a manager of the legal entity, or the person himself. */
  async setWeekHours(user: ProjectsUser, id: string, weekHours: number) {
    if (id !== user.id && !this.access.isManager(user)) {
      throw new ForbiddenException('Норму змінює керівник юрособи або сама людина');
    }
    const done = await this.db.query(
      `UPDATE accounts SET week_hours = $3 WHERE id = $1 AND legal_entity_id = $2 RETURNING id`,
      [id, this.access.entityOf(user), weekHours],
    );
    if (!(done as unknown[][])[0]?.length) throw new NotFoundException('Людину не знайдено');
    await this.audit.record(user, 'UPDATE', 'account', id, ['weekHours'], null);
    return { id, weekHours };
  }

  /** The chart as a workbook: the issues by projects and the load of the people by weeks. */
  async exportXlsx(user: ProjectsUser, query: WorkloadQueryDto): Promise<{ file: Buffer; name: string }> {
    const view = await this.view(user, query);
    const [entity] = (await this.db.query(`SELECT industry FROM legal_entities WHERE id = $1`, [
      this.access.entityOf(user),
    ])) as { industry: string | null }[];
    // the words of the company; story points only where they are a thing (IT)
    const words = vocabularyOf(entity?.industry);
    const sp = <T>(v: T): T[] => (words.points ? [v] : []);
    const h = (m: number | null) => (m === null ? null : Math.round((m / 60) * 10) / 10);
    const issues: (string | number | null)[][] = [
      [
        'Проєкт',
        'Ключ',
        'Тип',
        'Назва',
        'Батьківська',
        'Виконавець',
        'Статус',
        'Початок',
        'Термін',
        ...sp('SP'),
        'Оцінка, год',
        'Витрачено, год',
        'Залишилось, год',
        'Готово, %',
      ],
    ];
    const TYPE: Record<IssueType, string> = words.types;
    for (const p of view.projects) {
      issues.push([
        p.name,
        p.key,
        'Проєкт',
        p.name,
        null,
        p.lead?.fullName ?? null,
        null,
        ua(p.start),
        p.deadlineDate ? `${ua(p.deadlineDate)}${p.deadlineTime ? ` ${p.deadlineTime}` : ''}` : null,
        ...sp(null),
        null,
        null,
        null,
        p.progress,
      ]);
      for (const i of p.issues) {
        issues.push([
          p.name,
          i.key,
          TYPE[i.type],
          i.title,
          i.parentKey,
          i.assignee?.fullName ?? null,
          i.status,
          ua(i.start),
          i.end ? `${ua(i.end)}${i.dueTime ? ` ${i.dueTime}` : ''}` : null,
          ...sp(i.storyPoints),
          h(i.time.estimate),
          h(i.time.spent),
          h(i.time.remaining),
          i.progress,
        ]);
      }
    }
    const weeks = [...new Set(daysBetween(view.from, view.to).map(mondayOf))];
    const people: (string | number | null)[][] = [['Людина', 'Норма, год/тиж.', ...weeks.map((w) => `з ${ua(w)}`)]];
    for (const p of view.people) {
      const byWeek = new Map<string, number>();
      for (const [d, m] of Object.entries(p.days)) byWeek.set(mondayOf(d), (byWeek.get(mondayOf(d)) ?? 0) + m);
      people.push([p.fullName, p.weekHours, ...weeks.map((w) => h(byWeek.get(w) ?? 0))]);
    }
    const file = xlsx([
      {
        name: 'Задачі',
        rows: issues,
        widths: [22, 9, 12, 44, 11, 22, 16, 11, 17, ...sp(5), 11, 13, 14, 10],
      },
      { name: 'Завантаження людей', rows: people, widths: [28, 14, ...weeks.map(() => 11)] },
    ]);
    return { file, name: `Завантаження-${view.from}-${view.to}.xlsx` };
  }

  /** Whom the person may report on: himself, and the people of the projects he leads (a manager — all of them). */
  async reportPeople(user: ProjectsUser): Promise<ReportPerson[]> {
    const led = (await this.visible(user)).filter((p) => this.access.isManager(user) || p.lead?.id === user.id);
    const rows: { id: string; full_name: string }[] = await this.db.query(
      `SELECT DISTINCT a.id, a.full_name FROM accounts a
        WHERE a.legal_entity_id = $1 AND a.is_active AND (a.id = $2 OR EXISTS (
              SELECT 1 FROM issues i WHERE i.project_id = ANY($3) AND i.assignee_id = a.id
              UNION SELECT 1 FROM issue_worklogs w JOIN issues i ON i.id = w.issue_id
               WHERE i.project_id = ANY($3) AND w.author_id = a.id
              UNION SELECT 1 FROM project_members m WHERE m.project_id = ANY($3) AND m.account_id = a.id))
        ORDER BY a.full_name`,
      [this.access.entityOf(user), user.id, led.map((p) => p.id)],
    );
    return rows.map((r) => ({ id: r.id, fullName: r.full_name }));
  }

  /** The PDF «дашборд працівника»: a page per person for the period. */
  async peopleReport(user: ProjectsUser, dto: PeopleReportDto): Promise<{ file: Buffer; name: string }> {
    const today = kyivDate(new Date());
    const { from, to } = this.period(dto, today);
    const allowed = new Set((await this.reportPeople(user)).map((p) => p.id));
    if (dto.people.some((id) => !allowed.has(id))) {
      throw new ForbiddenException('Звіт можна сформувати про себе та людей своїх проєктів');
    }
    // the projects: a lead sees the data of the projects he leads; anyone — his own work in the projects he sees
    const visible = await this.visible(user, dto.projects);
    const led = visible.filter((p) => this.access.isManager(user) || p.lead?.id === user.id);
    const rows = await this.issuesOf(visible.map((p) => p.id));
    const accounts: { id: string; full_name: string; week_hours: number }[] = await this.db.query(
      `SELECT id, full_name, week_hours FROM accounts WHERE id = ANY($1) AND legal_entity_id = $2 ORDER BY full_name`,
      [[...new Set(dto.people)], this.access.entityOf(user)],
    );
    const logs: { author_id: string; issue_id: string; project_id: string; day: string; minutes: number }[] =
      await this.db.query(
        `SELECT w.author_id, w.issue_id, i.project_id, to_char(w.started_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day,
                w.minutes
           FROM issue_worklogs w JOIN issues i ON i.id = w.issue_id
          WHERE w.author_id = ANY($1) AND i.project_id = ANY($2)
            AND (w.started_at AT TIME ZONE 'Europe/Kyiv')::date BETWEEN $3::date AND $4::date`,
        [accounts.map((a) => a.id), visible.map((p) => p.id), from, to],
      );
    const [{ company, industry }] = (await this.db.query(
      `SELECT name AS company, industry FROM legal_entities WHERE id = $1`,
      [this.access.entityOf(user)],
    )) as { company: string; industry: string | null }[];
    const projectOf = new Map(visible.map((p) => [p.id, p]));
    const weeks = [...new Set(daysBetween(from, to).map(mondayOf))];
    const workdays = daysBetween(from, to).filter(
      (d) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()),
    ).length;
    const reports: PersonReport[] = accounts.map((a) => {
      // someone else's data — only from the projects the person leads
      const scope = new Set((a.id === user.id ? visible : led).map((p) => p.id));
      const mine = rows.filter((r) => r.assignee_id === a.id && scope.has(r.project_id) && r.type !== 'epic');
      const myLogs = logs.filter((l) => l.author_id === a.id && scope.has(l.project_id));
      const loggedOn = new Set(myLogs.map((l) => l.issue_id));
      const closed = mine.filter((r) => r.category === 'done' && r.resolved && r.resolved >= from && r.resolved <= to);
      const open = mine.filter((r) => r.category !== 'done');
      const inProgress = open.filter((r) => r.category === 'progress');
      const overdue = open.filter((r) => r.due_date && r.due_date < today);
      const estimated = closed.filter((r) => r.estimate_minutes);
      const estSum = estimated.reduce((s, r) => s + (r.estimate_minutes ?? 0), 0);
      const relevant = mine.filter((r) => r.category !== 'done' || closed.includes(r) || loggedOn.has(r.id));
      const issues: PersonReportIssue[] = relevant
        .sort(
          (x, y) =>
            Number(x.category === 'done') - Number(y.category === 'done') ||
            (x.due_date ?? '9').localeCompare(y.due_date ?? '9'),
        )
        .map((r) => ({
          key: issueKey(projectOf.get(r.project_id)!.key, r.number),
          title: r.title,
          project: projectOf.get(r.project_id)!.name,
          status: r.status,
          storyPoints: r.story_points,
          estimate: r.estimate_minutes,
          spent: r.spent,
          due: r.due_date ? `${ua(r.due_date)}${r.due_time ? `, ${r.due_time}` : ''}` : '',
          overdue: r.category !== 'done' && !!r.due_date && r.due_date < today,
        }));
      const byWeek = new Map<string, number>();
      for (const l of myLogs) byWeek.set(mondayOf(l.day), (byWeek.get(mondayOf(l.day)) ?? 0) + l.minutes);
      const byProject = new Map<string, number>();
      for (const l of myLogs) byProject.set(l.project_id, (byProject.get(l.project_id) ?? 0) + l.minutes);
      const logged = myLogs.reduce((s, l) => s + l.minutes, 0);
      return {
        fullName: a.full_name,
        projects: [...new Set([...mine.map((r) => r.project_id), ...myLogs.map((l) => l.project_id)])].map(
          (id) => projectOf.get(id)!.name,
        ),
        closed: closed.length,
        closedPoints: closed.reduce((s, r) => s + (r.story_points ?? 0), 0),
        inProgress: inProgress.length,
        inProgressPoints: inProgress.reduce((s, r) => s + (r.story_points ?? 0), 0),
        overdue: overdue.length,
        overdueKeys: overdue.map((r) => issueKey(projectOf.get(r.project_id)!.key, r.number)),
        logged,
        norm: Math.round((a.week_hours * 60 * workdays) / 5),
        accuracy: estSum ? Math.round((estimated.reduce((s, r) => s + r.spent, 0) / estSum) * 100) : null,
        weeks: weeks.map((w) => ({
          label: `${Number(w.slice(8, 10))}.${w.slice(5, 7)}`,
          minutes: byWeek.get(w) ?? 0,
          norm: a.week_hours * 60,
        })),
        issues,
        byProject: [...byProject]
          .sort((x, y) => y[1] - x[1])
          .map(([id, minutes]) => ({ name: projectOf.get(id)!.name, color: projectOf.get(id)!.color, minutes })),
      };
    });
    const now = new Date();
    const file = await personReportPdf(reports, {
      company,
      points: vocabularyOf(industry).points,
      period: `${ua(from)} – ${ua(to)}`,
      generatedAt: now.toLocaleString('uk-UA', {
        timeZone: 'Europe/Kyiv',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
    await this.audit.record(user, 'EXPORT', 'people_report', user.id, ['people', 'period'], null);
    return { file, name: `Дашборд-працівників-${from}-${to}.pdf` };
  }
}
