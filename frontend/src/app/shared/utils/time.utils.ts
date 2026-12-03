import { DAY_MINUTES, DEADLINE_SOON_DAYS, WEEK_MINUTES } from '../constants/time.constants';

const UNITS: Record<string, number> = {
  т: WEEK_MINUTES,
  тиж: WEEK_MINUTES,
  w: WEEK_MINUTES,
  д: DAY_MINUTES,
  дн: DAY_MINUTES,
  d: DAY_MINUTES,
  г: 60,
  год: 60,
  h: 60,
  хв: 1,
  m: 1,
};

/**
 * Time as Jira takes it: «2г 30хв», «1д», «45хв», «1т 2д», «1.5г»; a bare number — hours. null — not such a text.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase().replace(',', '.');
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
  let total = 0;
  let rest = t;
  const re = /^\s*(\d+(?:\.\d+)?)\s*(тиж|т|дн|д|год|г|хв|w|d|h|m)\b\.?/u;
  while (rest.trim()) {
    const m =
      re.exec(rest) ?? /^\s*(\d+(?:\.\d+)?)\s*(тиж|т|дн|д|год|г|хв|w|d|h|m)(?=\d|\s|$)/u.exec(rest);
    if (!m) return null;
    total += Number(m[1]) * UNITS[m[2]!]!;
    rest = rest.slice(m[0].length);
  }
  return Math.round(total);
}

/** 150 → «2 год 30 хв». */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} хв`;
  return m ? `${h} год ${m} хв` : `${h} год`;
}

/** 150 → «2г 30хв» — the form the field of time takes back. */
export function durationInput(minutes: number | null | undefined): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}г` : '', m ? `${m}хв` : ''].filter(Boolean).join(' ');
}

/** The bar of «Облік часу»: the shares of the logged, the left and the time over the estimate. */
export function timeBar(spent: number, remaining: number | null, estimate: number | null) {
  const left = remaining ?? (estimate !== null ? Math.max(0, estimate - spent) : 0);
  const total = spent + left;
  const over = estimate !== null && spent + left > estimate ? spent + left - estimate : 0;
  if (!total) return { spent: 0, left: 0, over: 0 };
  return {
    spent: Math.round(((spent - Math.min(over, spent)) / total) * 1000) / 10,
    over: Math.round((Math.min(over, spent) / total) * 1000) / 10,
    left: Math.round((left / total) * 1000) / 10,
  };
}

/** «2026-12-19», «18:00» → «19.12.2026, 18:00». */
export function dateTimeText(date: string | null, time?: string | null): string {
  if (!date) return '';
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}${time ? `, ${time}` : ''}`;
}

/** The value of the date field with the hour ↔ the date and the hour apart. */
export const joinDateTime = (date: string | null, time: string | null) =>
  date ? (time ? `${date}T${time}` : date) : '';
export function splitDateTime(
  value: string,
): { date: string | null; time: string | null } | 'invalid' {
  if (!value) return { date: null, time: null };
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(value);
  return m ? { date: m[1]!, time: m[2] ?? null } : 'invalid';
}

/** How far the deadline is: «через 25 дн.» (grey), a week or less (yellow), «прострочено 4 дн.» (red). */
export function deadlineState(
  date: string | null,
  today: string,
): { text: string; tone: 'ok' | 'soon' | 'late' | 'none' } {
  if (!date) return { text: 'без дедлайну', tone: 'none' };
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
  if (days < 0) return { text: `прострочено ${-days} дн.`, tone: 'late' };
  if (days === 0) return { text: 'сьогодні', tone: 'soon' };
  if (days === 1) return { text: 'завтра', tone: 'soon' };
  return { text: `через ${days} дн.`, tone: days <= DEADLINE_SOON_DAYS ? 'soon' : 'ok' };
}

/** Today, «YYYY-MM-DD», in the browser. */
export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Now, «HH:MM», rounded down to 30 minutes — the start of a new record of time. */
export function nowSlot(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(now.getHours())}:${now.getMinutes() < 30 ? '00' : '30'}`;
}
