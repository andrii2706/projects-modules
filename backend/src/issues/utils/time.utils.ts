/** The story points of the planning poker: Fibonacci only; «?» is no estimate (null). */
export const STORY_POINTS = [0, 1, 2, 3, 5, 8, 13, 21] as const;

/** A day of work — 8 hours, a week — 5 days (as in Jira). */
export const DAY_MINUTES = 8 * 60;

/** 150 → «2 год 30 хв», 0 → «0 хв». */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} хв`;
  return m ? `${h} год ${m} хв` : `${h} год`;
}

/** What is left of an issue: set by hand, otherwise the estimate minus the time logged (not below 0). */
export function remainingOf(estimate: number | null, spent: number, manual: number | null): number | null {
  if (manual !== null) return manual;
  if (estimate === null) return null;
  return Math.max(0, estimate - spent);
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isWorkday = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;

/** The days from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = dayOf(from); d <= dayOf(to); d = new Date(d.getTime() + 86_400_000)) out.push(isoDay(d));
  return out;
}

export interface LoadItem {
  /** What is left, in minutes. */
  remaining: number;
  /** The planned start (or the creation) and the due date; null due — no load is planned. */
  start: string;
  due: string | null;
}

/**
 * The load of one person by day: what is left of each open issue is spread evenly over the working days from its
 * start (not before today) to its due date. An overdue issue weighs on today; a weekend-only span — on its last day.
 */
export function loadByDay(items: readonly LoadItem[], today: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (day: string, minutes: number) => out.set(day, (out.get(day) ?? 0) + minutes);
  for (const item of items) {
    if (!item.due || item.remaining <= 0) continue;
    const from = item.start > today ? item.start : today;
    if (item.due < from) {
      add(today, item.remaining);
      continue;
    }
    const days = daysBetween(from, item.due).filter((d) => isWorkday(dayOf(d)));
    if (!days.length) {
      add(item.due, item.remaining);
      continue;
    }
    const share = item.remaining / days.length;
    for (const d of days) add(d, share);
  }
  for (const [k, v] of out) out.set(k, Math.round(v));
  return out;
}

/** «YYYY-MM-DD» of the Monday of the week of a day. */
export function mondayOf(iso: string): string {
  const d = dayOf(iso);
  return isoDay(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000));
}

/** Progress of an issue, 0–100: by the hours when estimated, otherwise finished or not. */
export function progressOf(spent: number, remaining: number | null, done: boolean): number {
  if (done) return 100;
  if (remaining === null) return 0;
  const total = spent + remaining;
  return total ? Math.min(100, Math.round((spent / total) * 100)) : 0;
}
