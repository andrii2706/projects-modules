import { CATEGORY_COLORS } from '../constants/projects.constants';
import { STAGE_SHADES } from '../constants/dashboard.constants';
import type { DashboardAlert, DashboardStage } from '../interfaces/dashboard.interface';
import { addDays, plural, shortDate, todayIso } from './projects.utils';

/**
 * The colours of the stages of a project by what each column means; a second (third…) column of the same meaning
 * takes the next shade, so «У роботі» and «На перевірці» differ on the bar.
 */
export function stageColors(stages: readonly Pick<DashboardStage, 'category'>[]): string[] {
  const seen = { todo: 0, progress: 0, done: 0 };
  return stages.map((s) => {
    const shades = STAGE_SHADES[s.category];
    return shades[seen[s.category]++ % shades.length] ?? CATEGORY_COLORS[s.category];
  });
}

/** The share of the bar, in per cent (0 for an empty total). */
export const share = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

/** «+4 до попередніх 14 днів», «−2 …», «як і за попередні 14 днів». */
export function deltaText(now: number, before: number, days: number): string {
  const d = now - before;
  const period = plural(days, ['день', 'дні', 'днів']);
  if (d === 0) return `як і за попередні ${period}`;
  return `${d > 0 ? '+' : '−'}${Math.abs(d)} до попередніх ${period}`;
}

/** 2.94 → «2,9 дн»; null → «—». */
export function daysText(days: number | null): string {
  if (days === null) return '—';
  return `${days.toLocaleString('uk-UA', { maximumFractionDigits: 1, minimumFractionDigits: days < 10 ? 1 : 0 })} дн`;
}

/** The last action of a person: «сьогодні», «вчора», «5 днів тому», «ще не було». */
export function lastActivityText(iso: string | null, today = todayIso()): string {
  if (!iso) return 'ще не було';
  const day = todayIso(new Date(iso));
  if (day >= today) return 'сьогодні';
  if (day === addDays(today, -1)) return 'вчора';
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000,
  );
  return `${plural(days, ['день', 'дні', 'днів'])} тому`;
}

/** A week of the chart: its Monday → «09.11». */
export const weekLabel = (monday: string) => shortDate(monday);

/** The line of «Потребує уваги» and where it leads. */
export function alertText(a: DashboardAlert): {
  text: string;
  link: string[] | null;
  query?: Record<string, string>;
} {
  switch (a.kind) {
    case 'overdue':
      return {
        text: `${a.issueKey} прострочена на ${plural(a.days ?? 0, ['день', 'дні', 'днів'])}${a.person ? ` · ${a.person.fullName}` : ''}`,
        link: ['/i', a.issueKey!],
      };
    case 'stale':
      return {
        text: `${a.issueKey} «У роботі» вже ${plural(a.days ?? 0, ['день', 'дні', 'днів'])} без змін`,
        link: ['/i', a.issueKey!],
      };
    case 'wip':
      return {
        text: `${a.projectKey}: «${a.column}» ${(a.count ?? 0) > (a.limit ?? 0) ? 'понад ліміт' : 'на межі ліміту'} (${a.count} з ${a.limit})`,
        link: ['/p', a.projectKey],
      };
    case 'idle':
      return {
        text: `${a.person?.fullName} — ${plural(a.count ?? 0, ['задача', 'задачі', 'задач'])} не почато, жодної в роботі`,
        link: null,
      };
    case 'unassigned':
      return {
        text: `${plural(a.count ?? 0, ['задача', 'задачі', 'задач'])} без виконавця в ${a.projectKey}`,
        link: ['/p', a.projectKey],
      };
  }
}
