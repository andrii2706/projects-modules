import type { PreviewColumn } from '../../../shared/interfaces/login-preview.interface';

/** The board on the sign-in page: a made-up project, nothing from a real account. */
export const PREVIEW_PROJECT = 'Документообіг';

export const PREVIEW_COLUMNS: readonly PreviewColumn[] = [
  {
    title: 'До виконання',
    count: '5',
    cards: [
      {
        key: 'ДО-41',
        title: 'Маршрут погодження наказів',
        label: { text: 'маршрути', tone: 'blue' },
        initials: 'ОК',
      },
      {
        key: 'ДО-44',
        title: 'Шаблон наказу про відпустку',
        label: { text: 'шаблони', tone: 'green' },
        initials: 'МГ',
      },
    ],
  },
  {
    title: 'У роботі',
    count: '2 / 3',
    cards: [
      {
        key: 'ДО-37',
        title: 'КЕП не підписує PDF понад 10 МБ',
        label: { text: 'помилка', tone: 'red' },
        initials: 'АП',
        due: '27 лист.',
      },
      {
        key: 'ДО-39',
        title: 'Реєстрація вхідних листів',
        label: { text: 'реєстр', tone: 'amber' },
        initials: 'ІГ',
      },
    ],
  },
  {
    title: 'Готово',
    count: '18',
    cards: [
      { key: 'ДО-31', title: 'Ознайомлення під підпис', initials: 'ОК', done: true },
      {
        key: 'ДО-28',
        title: 'Нумерація за видом і роком',
        label: { text: 'реєстр', tone: 'amber' },
        initials: 'АП',
        done: true,
      },
    ],
  },
];

/** The chips of the labels: soft background, dark text (readable on the white card). */
export const PREVIEW_TONES: Record<string, string> = {
  blue: 'bg-info/10 text-info',
  green: 'bg-ok/10 text-ok',
  amber: 'bg-warning/10 text-warning',
  red: 'bg-danger/10 text-danger',
};
