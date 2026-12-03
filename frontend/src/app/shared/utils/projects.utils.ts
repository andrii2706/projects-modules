import { HttpErrorResponse } from '@angular/common/http';
import {
  FIELD_LABELS,
  LABEL_COLORS,
  ENTRY_COOKIE,
  ENTRY_COOKIE_SECONDS,
  PORTAL_SSO,
  PRIORITY_LABELS,
  STATUS_MESSAGES,
} from '../constants/projects.constants';
import type { ApiError } from '../interfaces/auth.interface';
import { vocabularyOf } from '../constants/industry.constants';
import type { Vocabulary } from '../interfaces/industry.interface';
import type { ActivityItem, IssueEventView, IssueType } from '../interfaces/project.interface';

/** «1 проєкт», «3 проєкти», «5 проєктів». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const tens = n % 100;
  const ones = n % 10;
  const form =
    tens >= 11 && tens <= 14
      ? forms[2]
      : ones === 1
        ? forms[0]
        : ones >= 2 && ones <= 4
          ? forms[1]
          : forms[2];
  return `${n} ${form}`;
}

/** 2026-12-31 → 31.12.2026 */
export function uaDate(iso: string | null | undefined): string {
  return iso && /^\d{4}-\d{2}-\d{2}/.test(iso)
    ? iso.slice(0, 10).split('-').reverse().join('.')
    : '';
}

/** 2026-12-31 → 31.12 (the date of a card). */
export function shortDate(iso: string | null | undefined): string {
  return uaDate(iso).slice(0, 5);
}

/** Today in Kyiv: YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** late — the date has passed; soon — within 3 days; '' — later or none. */
export function dueState(
  due: string | null | undefined,
  today: string,
  done = false,
): 'late' | 'soon' | '' {
  if (!due || done) return '';
  if (due < today) return 'late';
  return due <= addDays(today, 3) ? 'soon' : '';
}

/** «5 хв тому», «2 год тому», «вчора», «18.11». */
export function relativeTime(iso: string, now = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'щойно';
  if (minutes < 60) return `${minutes} хв тому`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} год тому`;
  const day = todayIso(new Date(iso));
  if (day === addDays(todayIso(now), -1)) return 'вчора';
  return shortDate(day);
}

/** The colour of a label: always the same for the same text. */
export function labelColor(label: string): string {
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return LABEL_COLORS[hash % LABEL_COLORS.length]!;
}

/** What happened, in words: «змінив пріоритет на Високий», «перемістив у «Готово»». */
export function eventText(
  e: Pick<IssueEventView | ActivityItem, 'kind' | 'field' | 'to'>,
  words: Vocabulary = vocabularyOf('it'),
): string {
  switch (e.kind) {
    case 'created':
      return 'створив задачу';
    case 'moved':
      return `перемістив у «${e.to ?? ''}»`;
    case 'comment':
      return 'додав коментар';
    case 'worklog':
      return `записав час: ${e.to ?? ''}`;
    case 'checklist':
      if (e.field === 'done') return `виконав пункт «${e.to ?? ''}»`;
      if (e.field === 'undone') return `повернув пункт «${e.to ?? ''}»`;
      return `додав пункт «${e.to ?? ''}»`;
    case 'field': {
      const field =
        e.field === 'parentKey' ? `«${words.parent}»` : (FIELD_LABELS[e.field ?? ''] ?? 'поле');
      if (e.field === 'description') return 'змінив опис';
      if (e.to === null) return `прибрав ${field}`;
      const shown =
        e.field === 'priority'
          ? (PRIORITY_LABELS[e.to as keyof typeof PRIORITY_LABELS] ?? e.to)
          : e.field === 'type'
            ? (words.types[e.to as IssueType] ?? e.to)
            : e.field === 'dueDate' || e.field === 'startDate'
              ? uaDate(e.to)
              : e.to;
      return `змінив ${field} на «${shown}»`;
    }
    default:
      return 'змінив задачу';
  }
}

/**
 * Marks the trip to the portal for a ticket as «through the sign-in page of this module»: the session that comes
 * back ends the portal too at «Вийти» and shows this page again (a session from the portal goes back to it).
 */
export function markModuleEntry(): void {
  if (typeof document === 'undefined') return;
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${ENTRY_COOKIE}=login; Max-Age=${ENTRY_COOKIE_SECONDS}; Path=/; SameSite=Lax${secure}`;
}

/** The portal's entrance to this module that comes back to `next` (a page of this module). */
export function ssoUrl(next: string): string {
  return `${PORTAL_SSO}?next=${encodeURIComponent(next.startsWith('/projects/') ? next : '/projects/')}`;
}

/** «Документообіг» → «ДОК», «Портал вступника 3.0» → «ПВ»: the key a new project is offered (the same rule as the API). */
export function suggestKey(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-ZА-ЯІЇЄҐ0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => /^[A-ZА-ЯІЇЄҐ]/.test(w));
  const key = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  return key.slice(0, 10);
}

export function initials(fullName: string | null | undefined): string {
  return (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** The text of an API error for a person; the field errors — joined. */
export function apiMessage(
  error: unknown,
  fallback = 'Не вдалося виконати — спробуйте ще раз',
): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const body = (
    error.error && typeof error.error === 'object' ? error.error : null
  ) as ApiError | null;
  if (body?.errors?.length) return [...new Set(body.errors.map((e) => e.message))].join('; ');
  const message = Array.isArray(body?.message) ? body.message.join('; ') : body?.message;
  if (message && /[а-яіїєґ]/i.test(message)) return message;
  return STATUS_MESSAGES[error.status] ?? fallback;
}

/** The field errors of an answer: field → message (the form shows each under its field). */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  if (!(error instanceof HttpErrorResponse)) return {};
  const list = (error.error as ApiError | null)?.errors ?? [];
  return Object.fromEntries(list.map((e) => [e.field, e.message]));
}

/** The key goes into a field (an input, a text area, an editable block) — not a shortcut of the page. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return !!el.closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"]',
  );
}
