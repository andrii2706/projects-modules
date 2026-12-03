import type {
  DashboardAlert,
  DashboardPerson,
  DashboardProject,
  DashboardStage,
} from '../../shared/interfaces/dashboard.interface.js';
import type { ColumnCategory, IssueType, PersonRef, ProjectType } from '../../shared/interfaces/project.interface.js';

export interface ProjectRow {
  id: string;
  key: string;
  name: string;
  color: string;
  type: ProjectType;
  lead_id: string | null;
}

export interface ColumnRow {
  id: string;
  project_id: string;
  name: string;
  category: ColumnCategory;
  wip_limit: number | null;
}

/** How many issues of one assignee (null — nobody) are in one column now; overdue among them. */
export interface CountRow {
  column_id: string;
  assignee_id: string | null;
  count: number;
  overdue: number;
}

export interface IssueAlertRow {
  key: string;
  number: number;
  type: IssueType;
  assignee_id: string | null;
  days: number;
}

/** The projects with their stages (the columns in order) and the counts. */
export function buildProjects(
  projects: readonly ProjectRow[],
  columns: readonly ColumnRow[],
  counts: readonly CountRow[],
  names: ReadonlyMap<string, string>,
): DashboardProject[] {
  const byColumn = new Map<string, { count: number; overdue: number }>();
  for (const r of counts) {
    const c = byColumn.get(r.column_id) ?? { count: 0, overdue: 0 };
    c.count += r.count;
    c.overdue += r.overdue;
    byColumn.set(r.column_id, c);
  }
  return projects.map((p) => {
    const stages: DashboardStage[] = columns
      .filter((c) => c.project_id === p.id)
      .map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        count: byColumn.get(c.id)?.count ?? 0,
        wipLimit: c.wip_limit,
      }));
    const ids = new Set(stages.map((s) => s.id));
    return {
      key: p.key,
      name: p.name,
      color: p.color,
      type: p.type,
      lead: p.lead_id && names.has(p.lead_id) ? { id: p.lead_id, fullName: names.get(p.lead_id)! } : null,
      stages,
      total: stages.reduce((n, s) => n + s.count, 0),
      done: stages.filter((s) => s.category === 'done').reduce((n, s) => n + s.count, 0),
      overdue: [...byColumn].filter(([id]) => ids.has(id)).reduce((n, [, c]) => n + c.overdue, 0),
    };
  });
}

/** The people with issues in reach: per project the counts by stage, finished in the period, overdue, last action. */
export function buildPeople(
  projects: readonly DashboardProject[],
  counts: readonly CountRow[],
  doneBy: ReadonlyMap<string, number>,
  lastBy: ReadonlyMap<string, Date>,
  names: ReadonlyMap<string, string>,
): DashboardPerson[] {
  const stageOf = new Map<string, { key: string; index: number; size: number }>();
  for (const p of projects) {
    p.stages.forEach((s, index) => stageOf.set(s.id, { key: p.key, index, size: p.stages.length }));
  }
  const people = new Map<string, DashboardPerson>();
  for (const r of counts) {
    if (!r.assignee_id) continue;
    const stage = stageOf.get(r.column_id);
    if (!stage) continue;
    const person = people.get(r.assignee_id) ?? {
      id: r.assignee_id,
      fullName: names.get(r.assignee_id) ?? 'Колишній користувач',
      byProject: {},
      done: doneBy.get(r.assignee_id) ?? 0,
      overdue: 0,
      lastActivityAt: lastBy.get(r.assignee_id)?.toISOString() ?? null,
    };
    const row = (person.byProject[stage.key] ??= Array.from({ length: stage.size }, () => 0));
    row[stage.index]! += r.count;
    person.overdue += r.overdue;
    people.set(r.assignee_id, person);
  }
  return [...people.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'uk'));
}

/**
 * «Потребує уваги», the most urgent first: overdue issues, columns at or over their limit, issues «У роботі» without
 * changes, people with issues not started and none in work, issues without an assignee.
 */
export function buildAlerts(
  projects: readonly DashboardProject[],
  people: readonly DashboardPerson[],
  overdue: readonly IssueAlertRow[],
  stale: readonly IssueAlertRow[],
  unassigned: ReadonlyMap<string, number>,
  names: ReadonlyMap<string, string>,
  max: number,
): DashboardAlert[] {
  const person = (id: string | null): PersonRef | undefined =>
    id ? { id, fullName: names.get(id) ?? 'Колишній користувач' } : undefined;
  const projectOf = (key: string) => key.split('-')[0]!;
  const alerts: DashboardAlert[] = [];
  for (const i of overdue) {
    alerts.push({
      kind: 'overdue',
      projectKey: projectOf(i.key),
      issueKey: i.key,
      issueType: i.type,
      person: person(i.assignee_id),
      days: i.days,
    });
  }
  for (const p of projects) {
    for (const s of p.stages) {
      if (s.category !== 'done' && s.wipLimit !== null && s.count >= s.wipLimit) {
        alerts.push({ kind: 'wip', projectKey: p.key, column: s.name, count: s.count, limit: s.wipLimit });
      }
    }
  }
  for (const i of stale) {
    alerts.push({
      kind: 'stale',
      projectKey: projectOf(i.key),
      issueKey: i.key,
      issueType: i.type,
      person: person(i.assignee_id),
      days: i.days,
    });
  }
  for (const someone of people) {
    let todo = 0;
    let work = 0;
    for (const p of projects) {
      const row = someone.byProject[p.key];
      if (!row) continue;
      p.stages.forEach((s, i) => {
        if (s.category === 'todo') todo += row[i] ?? 0;
        if (s.category === 'progress') work += row[i] ?? 0;
      });
    }
    if (todo > 0 && work === 0) {
      alerts.push({
        kind: 'idle',
        projectKey: '',
        person: { id: someone.id, fullName: someone.fullName },
        count: todo,
      });
    }
  }
  for (const [key, count] of unassigned) {
    if (count > 0) alerts.push({ kind: 'unassigned', projectKey: key, count });
  }
  return alerts.slice(0, max);
}

/** The median of the numbers; null — none. */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The Mondays of the last `weeks` weeks up to `today` (YYYY-MM-DD), oldest first, with the counts or 0. */
export function weekSeries(today: string, weeks: number, counts: ReadonlyMap<string, number>) {
  const d = new Date(`${today}T00:00:00Z`);
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
  const out: { week: string; done: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const week = new Date(monday.getTime() - i * 7 * 86_400_000).toISOString().slice(0, 10);
    out.push({ week, done: counts.get(week) ?? 0 });
  }
  return out;
}
