import type { NotifyEvent } from '../shared/interfaces/notification.interface.js';

/** The changes of one issue within so many minutes — one letter. */
export const GROUP_MINUTES = 10;
/** At most so many letters to one person within an hour; the rest wait for the next hour. */
export const HOURLY_CAP = 10;
/** At most so many letters in one tick (a minute) for the whole system — the limit of the mail server. */
export const LETTERS_PER_TICK = 60;
/** How often the timer of the process runs the notifications (NOTIFY_TICK=interval). */
export const TICK_MS = 60_000;
/** The events taken from the history in one tick. */
export const EVENTS_PER_TICK = 2000;
/** A letter that failed is tried again so many times (after 1, 2, 4, 8 … minutes), then given up. */
export const MAX_ATTEMPTS = 6;
/** The letters sent are kept for the hourly limit and for the trace, then deleted. */
export const KEEP_SENT_DAYS = 30;
/** At most so many changes of one issue in a letter (the latest). */
export const CHANGES_PER_ISSUE = 30;
/** At most so many issues in one letter; the rest — «ще N задач». */
export const ISSUES_PER_LETTER = 20;

/** The days and the hours of the letters are Kyiv ones. */
export const NOTIFY_TZ = 'Europe/Kyiv';
/** «Не надсилати вночі»: from 21:00 to 8:00. */
export const QUIET_FROM_HOUR = 21;
export const QUIET_TO_HOUR = 8;
/** The daily letters, the reminders of due dates and the summary of a lead come at 9:00. */
export const MORNING_HOUR = 9;
/** The weekly summary — on Monday (1). */
export const DIGEST_WEEKDAY = 1;
/** «У роботі» without changes so long — in the summary. */
export const STALE_DAYS = 7;

/** What a person gets by default; «assigned» is always on. */
export const DEFAULT_EVENTS: Record<NotifyEvent, boolean> = {
  assigned: true,
  comment: true,
  status: true,
  due: true,
  estimate: false,
  details: false,
  created: false,
};
export const NOTIFY_EVENTS = Object.keys(DEFAULT_EVENTS) as NotifyEvent[];
/** Cannot be turned off: one must know that an issue became theirs. */
export const LOCKED_EVENTS: readonly NotifyEvent[] = ['assigned'];

/** The names of the fields in the letters. */
export const FIELD_LABELS: Record<string, string> = {
  status: 'Статус',
  assigneeId: 'Виконавець',
  dueDate: 'Термін',
  dueTime: 'Година терміну',
  startDate: 'Початок',
  startTime: 'Година початку',
  storyPoints: 'Story points',
  estimateMinutes: 'Оцінка, год',
  remainingMinutes: 'Залишилось',
  priority: 'Пріоритет',
  title: 'Назва',
  type: 'Тип',
  labels: 'Мітки',
  parentKey: 'Епік',
  description: 'Опис',
  cover: 'Обкладинка',
};

/** The values of the priorities and the types as people read them. */
export const VALUE_LABELS: Record<string, Record<string, string>> = {
  priority: { highest: 'Найвищий', high: 'Високий', medium: 'Середній', low: 'Низький', lowest: 'Найнижчий' },
  type: { epic: 'Епік', story: 'Історія', task: 'Задача', bug: 'Помилка', subtask: 'Підзадача' },
};
