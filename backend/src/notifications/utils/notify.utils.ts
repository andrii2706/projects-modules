import type { Vocabulary } from '../../projects/industry.constants.js';
import type { NotifyCadence, NotifyEvent, QueuedChange } from '../../shared/interfaces/notification.interface.js';
import type { IssueType } from '../../shared/interfaces/project.interface.js';
import {
  FIELD_LABELS,
  GROUP_MINUTES,
  MORNING_HOUR,
  NOTIFY_TZ,
  QUIET_FROM_HOUR,
  QUIET_TO_HOUR,
  VALUE_LABELS,
} from '../notifications.constants.js';

/** What setting decides whether a person hears of an event of the history of an issue; null — of nothing. */
export function eventCategory(kind: string, field: string | null): NotifyEvent | null {
  switch (kind) {
    case 'created':
      return 'created';
    case 'moved':
      return 'status';
    case 'comment':
      return 'comment';
    case 'checklist':
      return 'details';
    case 'field':
      if (field === 'assigneeId') return 'assigned';
      if (field === 'dueDate' || field === 'dueTime' || field === 'startDate' || field === 'startTime') return 'due';
      if (
        field === 'storyPoints' ||
        field === 'priority' ||
        field === 'estimateMinutes' ||
        field === 'remainingMinutes'
      )
        return 'estimate';
      return 'details';
    default:
      return null;
  }
}

/** The date and the hour of a moment in Kyiv. */
export function kyivParts(at: Date): { y: number; m: number; d: number; h: number; min: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: NOTIFY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { y: +get('year'), m: +get('month'), d: +get('day'), h: +get('hour'), min: +get('minute'), weekday };
}

/** The moment of `h`:00 Kyiv time on the Kyiv date y-m-d (summer and winter time alike). */
export function atKyiv(y: number, m: number, d: number, h: number): Date {
  const guess = Date.UTC(y, m - 1, d, h);
  const p = kyivParts(new Date(guess));
  const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  return new Date(guess - (shown - guess));
}

/** YYYY-MM-DD of the Kyiv day of a moment. */
export function kyivDate(at: Date): string {
  const p = kyivParts(at);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** The first `hour`:00 Kyiv time after the moment. */
export function nextKyivHour(after: Date, hour: number): Date {
  const p = kyivParts(after);
  const today = atKyiv(p.y, p.m, p.d, hour);
  if (today > after) return today;
  const next = new Date(Date.UTC(p.y, p.m - 1, p.d) + 86_400_000);
  return atKyiv(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), hour);
}

/** A moment inside «тиша вночі» (21:00–8:00 Kyiv). */
export function isQuiet(at: Date): boolean {
  const h = kyivParts(at).h;
  return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR;
}

/**
 * When the letter about a change goes: after the window of grouping (one letter for the changes of 10 minutes),
 * at the next full hour, or at 9:00 of the next morning; never at night when the person asked for quiet.
 */
export function sendAfter(eventAt: Date, cadence: NotifyCadence, quietNights: boolean): Date {
  let at: Date;
  if (cadence === 'hourly') {
    at = new Date(Math.floor(eventAt.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  } else if (cadence === 'daily') {
    at = nextKyivHour(eventAt, MORNING_HOUR);
  } else {
    at = new Date(eventAt.getTime() + GROUP_MINUTES * 60_000);
  }
  return quietNights && isQuiet(at) ? nextKyivHour(at, QUIET_TO_HOUR) : at;
}

/** The Monday (YYYY-MM-DD, Kyiv) of the week of the moment. */
export function mondayOf(at: Date): string {
  const p = kyivParts(at);
  const back = (p.weekday + 6) % 7;
  return new Date(Date.UTC(p.y, p.m - 1, p.d) - back * 86_400_000).toISOString().slice(0, 10);
}

/** A value of a field as a person reads it: «Високий», 05.12.2026, «—» for nothing. */
export function valueText(field: string | null, value: string | null, words?: Vocabulary): string {
  if (value === null || value === '') return '—';
  if (field === 'type' && words) return words.types[value as IssueType] ?? value;
  if (field && VALUE_LABELS[field]?.[value]) return VALUE_LABELS[field]![value]!;
  if (field === 'dueDate' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-');
    return `${d}.${m}.${y}`;
  }
  return value;
}

/** One line of a letter: what changed, from what to what (texts of comments, descriptions, checklists — never). */
export interface ChangeLine {
  label: string;
  from: string | null;
  to: string;
  actorId: string | null;
  at: string;
}

/** The name of a field in a letter in the words of the company (the parent — «Епік», «Робота»…). */
function fieldLabel(field: string, words?: Vocabulary): string | undefined {
  if (field === 'parentKey' && words) return words.types.epic;
  return FIELD_LABELS[field];
}

export function changeLine(c: QueuedChange, words?: Vocabulary): ChangeLine {
  const base = { actorId: c.actorId, at: c.at };
  switch (c.kind) {
    case 'created':
      return { ...base, label: 'Створено', from: null, to: c.to ? `у колонці «${c.to}»` : 'нова задача' };
    case 'moved':
      return { ...base, label: FIELD_LABELS['status']!, from: c.from, to: c.to ?? '—' };
    case 'comment':
      return { ...base, label: 'Коментар', from: null, to: 'новий коментар — текст у задачі' };
    case 'checklist':
      return { ...base, label: 'Чекліст', from: null, to: c.field === 'done' ? 'пункт виконано' : 'чекліст змінено' };
    default: {
      const label = fieldLabel(c.field ?? '', words) ?? 'Зміна';
      if (c.field === 'description') return { ...base, label, from: null, to: 'опис змінено — текст у задачі' };
      return { ...base, label, from: valueText(c.field, c.from, words), to: valueText(c.field, c.to, words) };
    }
  }
}

/** The changes of one issue as lines: a field changed twice — once, from the first value to the last. */
export function mergeChanges(changes: readonly QueuedChange[], words?: Vocabulary): ChangeLine[] {
  const lines: ChangeLine[] = [];
  const byField = new Map<string, number>();
  for (const c of [...changes].sort((a, b) => a.at.localeCompare(b.at))) {
    const line = changeLine(c, words);
    const field = c.kind === 'field' || c.kind === 'moved' ? `${c.kind}:${c.field}` : null;
    const at = field ? byField.get(field) : undefined;
    if (at !== undefined) {
      const first = lines[at]!;
      lines[at] = { ...line, from: first.from };
    } else {
      if (field) byField.set(field, lines.length);
      lines.push(line);
    }
  }
  // a field that came back to where it was — not a change
  return lines.filter((l) => l.from === null || l.from !== l.to);
}

/** The subject of a letter about one issue: «ПВ-6: статус «У роботі», термін 05.12.2026». */
export function issueSubject(key: string, lines: readonly ChangeLine[]): string {
  const parts = lines.slice(0, 3).map((l) => {
    if (l.label === 'Коментар') return 'новий коментар';
    if (l.label === 'Створено') return 'нова задача';
    if (l.label === 'Опис' || l.label === 'Чекліст') return `${l.label.toLowerCase()} змінено`;
    return `${l.label.toLowerCase()} «${l.to}»`;
  });
  const more = lines.length > 3 ? ` і ще ${lines.length - 3}` : '';
  return `${key}: ${parts.join(', ') || 'зміни'}${more}`;
}
