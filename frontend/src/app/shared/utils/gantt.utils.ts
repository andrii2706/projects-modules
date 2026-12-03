import { GANTT_MONTHS, LOAD_OK_SHARE } from '../constants/gantt.constants';
import type {
  GanttBar,
  GanttColumn,
  GanttRow,
  GanttScale,
  LoadCell,
} from '../interfaces/gantt.interface';
import type { GanttProject, WorkloadPerson } from '../interfaces/project.interface';
import { addDays } from './projects.utils';

const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Days from a to b (b − a). */
export function dayDiff(a: string, b: string): number {
  return Math.round((day(b) - day(a)) / 86_400_000);
}

/** The Monday of the week of the day. */
export function mondayOfIso(iso: string): string {
  const wd = (new Date(day(iso)).getUTCDay() + 6) % 7;
  return addDays(iso, -wd);
}

const isWeekend = (iso: string) => [0, 6].includes(new Date(day(iso)).getUTCDay());
const dm = (iso: string) => `${+iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const lastOfMonth = (iso: string) =>
  new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).toISOString().slice(0, 10);

/** The columns of the axis between from and to (inclusive) at the scale. */
export function ganttColumns(from: string, to: string, scale: GanttScale): GanttColumn[] {
  const out: GanttColumn[] = [];
  let start = from;
  while (start <= to && out.length < 800) {
    let end: string;
    let label: string;
    if (scale === 'day') {
      end = start;
      label = String(+start.slice(8, 10));
    } else if (scale === 'week') {
      end = addDays(mondayOfIso(start), 6);
      label = dm(start);
    } else if (scale === 'month') {
      end = lastOfMonth(start);
      label = `${GANTT_MONTHS[+start.slice(5, 7) - 1]} ${start.slice(2, 4)}`;
    } else {
      const m = +start.slice(5, 7);
      const qEnd = Math.ceil(m / 3) * 3;
      end = new Date(Date.UTC(+start.slice(0, 4), qEnd, 0)).toISOString().slice(0, 10);
      label = `${Math.ceil(m / 3)} кв. ${start.slice(0, 4)}`;
    }
    if (end > to) end = to;
    out.push({
      start,
      end,
      label,
      days: dayDiff(start, end) + 1,
      weekend: scale === 'day' && isWeekend(start),
    });
    start = addDays(end, 1);
  }
  return out;
}

/** The bar of [start, end] on the axis [from, to]; null — outside the period. */
export function ganttBar(
  from: string,
  to: string,
  start: string,
  end: string | null,
  dayPx: number,
): GanttBar | null {
  const last = end && end >= start ? end : start;
  if (last < from || start > to) return null;
  const a = start < from ? from : start;
  const b = last > to ? to : last;
  return {
    left: dayDiff(from, a) * dayPx,
    width: Math.max(dayPx, (dayDiff(a, b) + 1) * dayPx),
    clippedStart: start < from,
    clippedEnd: last > to,
  };
}

/** The tree like in Jira: project → epic → story/task/bug → subtask. A parent not on the chart — the issue is at the top. */
export function ganttRows(
  projects: readonly GanttProject[],
  collapsed: ReadonlySet<string>,
): GanttRow[] {
  const rows: GanttRow[] = [];
  for (const project of projects) {
    const keys = new Set(project.issues.map((i) => i.key));
    const kids = new Map<string, typeof project.issues>();
    for (const i of project.issues) {
      const parent = i.parentKey && keys.has(i.parentKey) ? i.parentKey : '';
      kids.set(parent, [...(kids.get(parent) ?? []), i]);
    }
    rows.push({
      kind: 'project',
      key: project.key,
      depth: 0,
      project,
      hasChildren: project.issues.length > 0,
    });
    if (collapsed.has(project.key)) continue;
    const walk = (parent: string, depth: number) => {
      for (const issue of kids.get(parent) ?? []) {
        const has = (kids.get(issue.key) ?? []).length > 0;
        rows.push({ kind: 'issue', key: issue.key, depth, project, issue, hasChildren: has });
        if (has && !collapsed.has(issue.key)) walk(issue.key, depth + 1);
      }
    };
    walk('', 1);
  }
  return rows;
}

/** Work days (Mon–Fri) in [start, end]. */
export function workDays(start: string, end: string): number {
  let n = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) if (!isWeekend(d)) n++;
  return n;
}

/** The load of a person in a column: planned minutes against weekHours spread over the work days. */
export function loadCell(person: WorkloadPerson, col: GanttColumn): LoadCell {
  let planned = 0;
  let logged = 0;
  for (let d = col.start; d <= col.end; d = addDays(d, 1)) {
    planned += person.days[d] ?? 0;
    logged += person.logged[d] ?? 0;
  }
  const norm = Math.round(((person.weekHours * 60) / 5) * workDays(col.start, col.end));
  const share = norm ? planned / norm : planned ? Infinity : 0;
  const level = !planned ? 'none' : share > 1 ? 'over' : share >= LOAD_OK_SHARE ? 'ok' : 'low';
  return { planned, logged, norm, level };
}

/** Hours for a cell: «34» or «7,5». */
export function hoursText(minutes: number): string {
  const h = Math.round((minutes / 60) * 10) / 10;
  return String(h).replace('.', ',');
}

/** A moved bar: the new dates after a drag by so many days (move — both, end — only the due date). */
export function shiftDates(start: string, end: string | null, days: number, mode: 'move' | 'end') {
  const last = end ?? start;
  if (mode === 'end') {
    const next = addDays(last, days);
    return { startDate: start, dueDate: next < start ? start : next };
  }
  return { startDate: addDays(start, days), dueDate: addDays(last, days) };
}
