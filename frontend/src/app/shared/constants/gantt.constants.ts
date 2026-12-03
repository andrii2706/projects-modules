import type { GanttScale } from '../interfaces/gantt.interface';

/** The scales of «Завантаження» and how wide one day is on each (px). */
export const GANTT_SCALES: readonly {
  id: GanttScale;
  label: string;
  dayPx: number;
  weeks: number;
}[] = [
  { id: 'day', label: 'Дні', dayPx: 36, weeks: 4 },
  { id: 'week', label: 'Тижні', dayPx: 12, weeks: 12 },
  { id: 'month', label: 'Місяці', dayPx: 4, weeks: 26 },
  { id: 'quarter', label: 'Квартали', dayPx: 1.6, weeks: 52 },
];

export const GANTT_MONTHS = [
  'Січ',
  'Лют',
  'Бер',
  'Кві',
  'Тра',
  'Чер',
  'Лип',
  'Сер',
  'Вер',
  'Жов',
  'Лис',
  'Гру',
];

export const GANTT_MONTH_NAMES = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

/** The remembered scale of the viewer. */
export const GANTT_SCALE_KEY = 'mr.projects.gantt.scale';

/** Below so much of the norm a week is light, above 100% — overloaded. */
export const LOAD_OK_SHARE = 0.8;
