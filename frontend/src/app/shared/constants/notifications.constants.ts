import type {
  DigestCadence,
  NotifyCadence,
  NotifyEvent,
} from '../interfaces/notification.interface';

/** «Про що писати»: the events in the order of the page; `locked` — always on. */
export const NOTIFY_EVENT_ROWS: readonly { event: NotifyEvent; label: string; locked?: string }[] =
  [
    { event: 'assigned', label: 'Мене призначили виконавцем або зняли', locked: 'завжди' },
    { event: 'comment', label: 'Новий коментар у задачі, за якою я стежу' },
    { event: 'status', label: 'Змінився статус' },
    { event: 'due', label: 'Змінився термін; термін завтра або минув' },
    { event: 'estimate', label: 'Змінилась оцінка або пріоритет' },
    { event: 'details', label: 'Змінились назва, опис, епік, мітки, чекліст' },
    { event: 'created', label: 'Створено задачу в проєкті, яким я керую' },
  ];

export const CADENCE_ITEMS: readonly { value: NotifyCadence; label: string; hint: string }[] = [
  {
    value: 'instant',
    label: 'Одразу, зібрані за 10 хвилин',
    hint: 'Кілька змін однієї задачі — один лист',
  },
  { value: 'hourly', label: 'Раз на годину', hint: 'Усі зміни за годину — одним листом' },
  { value: 'daily', label: 'Раз на день о 9:00', hint: 'Усі зміни за добу — одним листом' },
];

export const DIGEST_ITEMS: readonly { value: DigestCadence; label: string; hint: string }[] = [
  {
    value: 'weekly',
    label: 'Щотижня, у понеділок о 9:00',
    hint: 'Стадії проєктів, люди, прострочене — за тиждень',
  },
  { value: 'daily', label: 'Щодня о 9:00', hint: 'Те саме за добу' },
  { value: 'off', label: 'Не надсилати', hint: 'Дивитимусь дашборд сам' },
];
