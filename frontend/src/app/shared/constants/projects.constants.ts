import type {
  ColumnCategory,
  IssuePriority,
  IssueType,
  QuickFilter,
} from '../interfaces/project.interface';

export const MODULE_TITLE = 'Керування проєктами';
/** The entrance of the portal to this module (SSO): signs in, if needed, and comes back with a ticket. */
/** At the bottom of every page — the same, static text in every application. */
export const COPYRIGHT_TEXT = '© ТОВ «ПАВ ІТ», 2026';
export const PORTAL_SSO = '/api/portal/sso/projects';
export const PORTAL_HOME = '/';
export const PORTAL_LOGOUT = '/api/portal/auth/logout';
/** Where this module lives on the domain, and its own sign-in page (the account of the portal). */
export const MODULE_BASE = '/projects/';
/** The sign-in page when the portal (its API: the accounts) does not answer. */
export const PORTAL_DOWN = 'Портал не відповідає — вхід зараз неможливий. Спробуйте за хвилину.';
export const MODULE_LOGIN = '/projects/login';

/** The own sign-in of this module (sold on its own): its API. */
export const AUTH_API = {
  options: 'api/auth/options',
  login: 'api/auth/login',
  loginCode: 'api/auth/login/code',
  loginSetup: 'api/auth/login/setup',
  loginEnable: 'api/auth/login/enable',
  changePassword: 'api/auth/change-password',
  signup: 'api/auth/signup',
  signupConfirm: 'api/auth/signup/confirm',
  forgot: 'api/auth/password/forgot',
  reset: 'api/auth/password/reset',
  invitation: 'api/auth/invitation',
  acceptInvitation: 'api/auth/invitation/accept',
  companies: 'api/auth/companies',
  company: 'api/auth/company',
} as const;

/** The rule of a new password, said under the field (the API checks the same). */
export const PASSWORD_RULE = 'Щонайменше 12 символів, літери й цифри, без частини email.';
export const PASSWORD_MIN = 12;
/** ЄДРПОУ (8 digits) or РНОКПП of a sole proprietor (10). */
export const COMPANY_CODE = /^(\d{8}|\d{10})$/;

/** The roles as the invitation page names them. */
export const INVITE_ROLE_LABELS: Record<string, string> = {
  ENTITY_ADMIN: 'керівник юрособи',
  DIRECTOR: 'директор',
  HR: 'кадровик',
};
/** The mark of «came in through the sign-in page of the module» for the API (auth.constants ENTRY_COOKIE). */
export const ENTRY_COOKIE = 'mr_projects_entry';
/** The mark lives only for the trip to the portal for a ticket and back, seconds. */
export const ENTRY_COOKIE_SECONDS = 300;

/** The side of the sign-in page: what the module is for, in one line, and what it does. */
export const MODULE_HEADLINE = 'Задачі команди — на одній дошці, від ідеї до «Готово».';
export const MODULE_FEATURES = [
  'Проєкти й дошки задач: Scrum, Kanban і прості списки',
  'Картки з мітками, чек-листами, термінами й виконавцями',
  'Історія змін і коментарі до кожної задачі',
];

/** The colour of the type square (as on the mocks). */
export const TYPE_COLORS: Record<IssueType, string> = {
  epic: '#6f4a9a',
  story: '#2f7a3b',
  task: '#2a5d8f',
  bug: '#b42318',
  subtask: '#5d6356',
};

/** The mark inside the type square. */
export const TYPE_ICONS: Record<IssueType, string> = {
  epic: 'M13 3 6 13h5l-1 8 7-10h-5z',
  story: 'M6 4h12v16l-6-4-6 4z',
  task: 'M5 12l4 4 10-10',
  bug: 'M12 5v9M12 18.5v.5',
  subtask: 'M8 5v7a3 3 0 0 0 3 3h7M15 12l3 3-3 3',
};

/** The marks drawn solid (a bolt, a flag) — at 16–18 px an outline of them is lost. */
export const TYPE_FILLED: readonly IssueType[] = ['epic', 'story'];

/** The types a new issue may take (a subtask is added from its issue). */
export const NEW_ISSUE_TYPES: readonly IssueType[] = ['task', 'story', 'bug', 'epic', 'subtask'];
export const ISSUE_TYPES: readonly IssueType[] = ['epic', 'story', 'task', 'bug', 'subtask'];

export const PRIORITY_LABELS: Record<IssuePriority, string> = {
  highest: 'Найвищий',
  high: 'Високий',
  medium: 'Середній',
  low: 'Низький',
  lowest: 'Найнижчий',
};
export const PRIORITY_MARKS: Record<IssuePriority, string> = {
  highest: '⇈',
  high: '↑',
  medium: '=',
  low: '↓',
  lowest: '⇊',
};
export const PRIORITIES: readonly IssuePriority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
/** The colour of the sign of a priority: the higher, the redder. */
export const PRIORITY_COLORS: Record<IssuePriority, string> = {
  highest: '#b42318',
  high: '#b42318',
  medium: '#5d6356',
  low: '#5d6356',
  lowest: '#5d6356',
};

export const CATEGORY_LABELS: Record<ColumnCategory, string> = {
  todo: 'До виконання',
  progress: 'У роботі',
  done: 'Готово',
};
export const CATEGORIES: readonly ColumnCategory[] = ['todo', 'progress', 'done'];
/** The roles of the portal that manage the legal entity: every project, the dashboard of all of them. */
export const MANAGER_ROLES = ['ADMIN', 'ENTITY_ADMIN', 'DIRECTOR'];
/** Columns on a board at most (as the API allows). */
export const MAX_COLUMNS = 12;
/** What a column means — short, for the switches of three (the menu of a column, a new column). */
export const CATEGORY_SHORT: Record<ColumnCategory, string> = {
  todo: 'Не почато',
  progress: 'У роботі',
  done: 'Готово',
};
/** What a column means — in a sentence, under the item of the list. */
export const CATEGORY_HINTS: Record<ColumnCategory, string> = {
  todo: 'Задача ще не почата',
  progress: 'Над задачею працюють; рахується в ліміт',
  done: 'Задача завершена',
};
/** The colour of a stage: the dot of a status, the bar of the dashboard. */
export const CATEGORY_COLORS: Record<ColumnCategory, string> = {
  todo: '#cfcdc4',
  progress: '#8a4b1c',
  done: '#2f7a3b',
};

/** The status chip of an issue by the meaning of its column. */
export const CATEGORY_CHIPS: Record<ColumnCategory, string> = {
  todo: 'bg-sunken text-ink',
  progress: 'bg-info/10 text-info',
  done: 'bg-ok/10 text-ok',
};

/** Project colours and card covers (the palette of the mocks). */
export const PALETTE = [
  '#8a4b1c',
  '#1f6f6a',
  '#2f5a84',
  '#4f5f37',
  '#5d4a86',
  '#9a6a12',
  '#b42318',
  '#3e4339',
];
/** Label colours (Trello): a label always gets the same one. */
export const LABEL_COLORS = [
  '#2f5a84',
  '#b42318',
  '#4f5f37',
  '#8a4b1c',
  '#5d4a86',
  '#1f6f6a',
  '#9a6a12',
];

export const QUICK_FILTERS: readonly { id: QuickFilter; label: string }[] = [
  { id: 'mine', label: 'Лише мої' },
  { id: 'bugs', label: 'Помилки' },
  { id: 'week', label: 'Строк цього тижня' },
  { id: 'unassigned', label: 'Без виконавця' },
];

/** The names of the fields in the history of an issue. */
export const FIELD_LABELS: Record<string, string> = {
  title: 'назву',
  type: 'тип',
  priority: 'пріоритет',
  assigneeId: 'виконавця',
  description: 'опис',
  labels: 'мітки',
  storyPoints: 'story points',
  estimateMinutes: 'оцінку в годинах',
  remainingMinutes: 'залишок часу',
  dueDate: 'термін',
  dueTime: 'годину терміну',
  startDate: 'початок',
  startTime: 'годину початку',
  cover: 'обкладинку',
  parentKey: 'батьківську задачу',
  status: 'статус',
};

export const STATUS_MESSAGES: Record<number, string> = {
  0: 'Немає зв’язку із сервером — перевірте інтернет і спробуйте ще раз',
  403: 'Недостатньо прав',
  404: 'Запис не знайдено',
  409: 'Дані змінилися — оновіть сторінку',
  502: 'Сервер ще запускається — зачекайте хвилину',
  503: 'Сервер ще запускається — зачекайте хвилину',
};
