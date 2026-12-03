import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AccessService } from '../projects/access.service.js';
import { MANAGER_ROLES } from '../projects/projects.constants.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { DashboardView } from '../shared/interfaces/dashboard.interface.js';
import {
  DASHBOARD_ALERTS_MAX,
  DASHBOARD_DEFAULT_DAYS,
  DASHBOARD_STALE_DAYS,
  DASHBOARD_TZ,
  DASHBOARD_WEEKS,
} from './dashboard.constants.js';
import type { DashboardQuery } from './dashboard.dto.js';
import {
  buildAlerts,
  buildPeople,
  buildProjects,
  median,
  weekSeries,
  type ColumnRow,
  type CountRow,
  type IssueAlertRow,
  type ProjectRow,
} from './utils/dashboard.utils.js';

/** Today in Kyiv — the due dates of the board are Kyiv dates. */
const TODAY = `(now() AT TIME ZONE '${DASHBOARD_TZ}')::date`;

/**
 * The dashboard of a lead: the projects he leads (a manager of the legal entity — all open projects of it) by stages,
 * the people by projects, the finished issues by weeks, what needs attention. Only counts and keys leave the server —
 * no titles or descriptions of issues.
 */
@Injectable()
export class DashboardService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: AccessService,
  ) {}

  private reach(user: ProjectsUser): Promise<ProjectRow[]> {
    const entity = this.access.entityOf(user);
    const manager = MANAGER_ROLES.includes(user.role);
    return this.db.query(
      `SELECT id, key, name, color, type, lead_id FROM projects
        WHERE legal_entity_id = $1 AND archived_at IS NULL ${manager ? '' : 'AND (lead_id = $2 OR (lead_id IS NULL AND created_by = $2))'}
        ORDER BY name`,
      manager ? [entity] : [entity, user.id],
    );
  }

  async view(user: ProjectsUser, query: DashboardQuery): Promise<DashboardView> {
    const all = await this.reach(user);
    if (!all.length && !MANAGER_ROLES.includes(user.role)) {
      throw new ForbiddenException('Дашборд — для керівника проєкту або керівника юрособи');
    }
    const days = query.days ?? DASHBOARD_DEFAULT_DAYS;
    const projects = query.project ? all.filter((p) => p.key === query.project) : all;
    if (query.project && !projects.length) throw new NotFoundException('Проєкт не знайдено');
    const ids = projects.map((p) => p.id);
    const allIds = all.map((p) => p.id);
    const who = query.assignee ?? null;
    // $2 — the assignee or null (everyone)
    const byWho = `($2::uuid IS NULL OR i.assignee_id = $2)`;

    const [columns, counts, done, cycles, weeks, last, overdue, stale, unassigned, everyone] = await Promise.all([
      this.db.query<ColumnRow[]>(
        `SELECT id, project_id, name, category, wip_limit FROM board_columns
          WHERE project_id = ANY($1) ORDER BY position`,
        [ids],
      ),
      this.db.query<CountRow[]>(
        `SELECT i.column_id, i.assignee_id, count(*)::int AS count,
                (count(*) FILTER (WHERE i.due_date < ${TODAY} AND i.resolved_at IS NULL))::int AS overdue
           FROM issues i WHERE i.project_id = ANY($1) AND ${byWho}
          GROUP BY i.column_id, i.assignee_id`,
        [ids, who],
      ),
      this.db.query<{ assignee_id: string | null; done: number; prev: number }[]>(
        `SELECT i.assignee_id,
                (count(*) FILTER (WHERE i.resolved_at >= now() - make_interval(days => $3)))::int AS done,
                (count(*) FILTER (WHERE i.resolved_at < now() - make_interval(days => $3)))::int AS prev
           FROM issues i
          WHERE i.project_id = ANY($1) AND ${byWho} AND i.resolved_at >= now() - make_interval(days => $3 * 2)
          GROUP BY i.assignee_id`,
        [ids, who, days],
      ),
      // from the first move on the board (the start of work) — or the creation — to «Готово», days
      this.db.query<{ days: number }[]>(
        `SELECT extract(epoch FROM i.resolved_at - coalesce(m.first_move, i.created_at)) / 86400 AS days
           FROM issues i
           LEFT JOIN LATERAL (
             SELECT min(e.at) AS first_move FROM issue_events e WHERE e.issue_id = i.id AND e.kind = 'moved'
           ) m ON true
          WHERE i.project_id = ANY($1) AND ${byWho} AND i.resolved_at >= now() - make_interval(days => $3)`,
        [ids, who, days],
      ),
      this.db.query<{ week: string; done: number }[]>(
        `SELECT to_char(date_trunc('week', i.resolved_at AT TIME ZONE '${DASHBOARD_TZ}'), 'YYYY-MM-DD') AS week,
                count(*)::int AS done
           FROM issues i
          WHERE i.project_id = ANY($1) AND ${byWho}
            AND i.resolved_at >= date_trunc('week', now() AT TIME ZONE '${DASHBOARD_TZ}') - make_interval(weeks => $3 - 1)
          GROUP BY 1`,
        [ids, who, DASHBOARD_WEEKS],
      ),
      this.db.query<{ actor_id: string; at: Date }[]>(
        `SELECT e.actor_id, max(e.at) AS at FROM issue_events e JOIN issues i ON i.id = e.issue_id
          WHERE i.project_id = ANY($1) AND e.actor_id IS NOT NULL GROUP BY e.actor_id`,
        [ids],
      ),
      this.db.query<IssueAlertRow[]>(
        `SELECT p.key || '-' || i.number AS key, i.number, i.type, i.assignee_id,
                (${TODAY} - i.due_date)::int AS days
           FROM issues i JOIN projects p ON p.id = i.project_id
          WHERE i.project_id = ANY($1) AND ${byWho} AND i.resolved_at IS NULL AND i.due_date < ${TODAY}
          ORDER BY i.due_date LIMIT $3`,
        [ids, who, DASHBOARD_ALERTS_MAX],
      ),
      this.db.query<IssueAlertRow[]>(
        `SELECT p.key || '-' || i.number AS key, i.number, i.type, i.assignee_id,
                (extract(epoch FROM now() - i.updated_at) / 86400)::int AS days
           FROM issues i JOIN projects p ON p.id = i.project_id JOIN board_columns c ON c.id = i.column_id
          WHERE i.project_id = ANY($1) AND ${byWho} AND c.category = 'progress'
            AND i.updated_at < now() - make_interval(days => $3)
          ORDER BY i.updated_at LIMIT $4`,
        [ids, who, DASHBOARD_STALE_DAYS, DASHBOARD_ALERTS_MAX],
      ),
      this.db.query<{ key: string; count: number }[]>(
        `SELECT p.key, count(*)::int AS count
           FROM issues i JOIN projects p ON p.id = i.project_id
          WHERE i.project_id = ANY($1) AND i.assignee_id IS NULL AND i.resolved_at IS NULL AND i.type <> 'epic'
          GROUP BY p.key`,
        [ids],
      ),
      // the people for the filter: assignees in every project in reach, and the leads
      this.db.query<{ id: string; full_name: string }[]>(
        `SELECT a.id, a.full_name FROM accounts a
          WHERE a.id IN (
            SELECT assignee_id FROM issues WHERE project_id = ANY($1) AND assignee_id IS NOT NULL
            UNION SELECT lead_id FROM projects WHERE id = ANY($1) AND lead_id IS NOT NULL
          )
          ORDER BY a.full_name`,
        [allIds],
      ),
    ]);

    const names = new Map(everyone.map((a) => [a.id, a.full_name]));
    const doneBy = new Map(done.filter((r) => r.assignee_id).map((r) => [r.assignee_id!, r.done]));
    const lastBy = new Map(last.map((r) => [r.actor_id, new Date(r.at)]));
    const dashProjects = buildProjects(projects, columns, counts, names);
    const people = buildPeople(dashProjects, counts, doneBy, lastBy, names);
    const categoryOf = new Map(columns.map((c) => [c.id, c.category]));
    const open = (category: string) =>
      counts.filter((r) => categoryOf.get(r.column_id) === category).reduce((n, r) => n + r.count, 0);
    const [{ today }] = (await this.db.query(`SELECT to_char(${TODAY}, 'YYYY-MM-DD') AS today`)) as { today: string }[];

    return {
      days,
      options: {
        projects: all.map((p) => ({ key: p.key, name: p.name, color: p.color })),
        people: everyone.map((a) => ({ id: a.id, fullName: a.full_name })),
      },
      kpi: {
        done: done.reduce((n, r) => n + r.done, 0),
        donePrev: done.reduce((n, r) => n + r.prev, 0),
        inProgress: open('progress'),
        todo: open('todo'),
        unassigned: who ? 0 : unassigned.reduce((n, r) => n + r.count, 0),
        overdue: counts.reduce((n, r) => n + r.overdue, 0),
        cycleDays: median(cycles.map((r) => Number(r.days))),
      },
      projects: dashProjects,
      people,
      weekly: weekSeries(today!, DASHBOARD_WEEKS, new Map(weeks.map((w) => [w.week, w.done]))),
      attention: buildAlerts(
        dashProjects,
        people,
        overdue,
        stale,
        who ? new Map() : new Map(unassigned.map((u) => [u.key, u.count])),
        names,
        DASHBOARD_ALERTS_MAX,
      ),
    };
  }
}
