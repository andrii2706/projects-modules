import type {
  ColumnCategory,
  IssuePriority,
  IssueType,
  MemberRole,
  ProjectType,
} from '../shared/interfaces/project.interface.js';

export const PROJECT_TYPES: readonly ProjectType[] = ['scrum', 'kanban', 'list'];
export const MEMBER_ROLES: readonly MemberRole[] = ['member', 'viewer'];
/** How many colleagues may be added to a project in one go. */
export const MEMBERS_AT_ONCE = 50;
export const COLUMN_CATEGORIES: readonly ColumnCategory[] = ['todo', 'progress', 'done'];
export const ISSUE_TYPES: readonly IssueType[] = ['epic', 'story', 'task', 'bug', 'subtask'];
export const ISSUE_PRIORITIES: readonly IssuePriority[] = ['highest', 'high', 'medium', 'low', 'lowest'];

/** The key of a project: 2–10 capital letters (Latin or Ukrainian) and digits, a letter first — «ПВ», «CRM2». */
export const PROJECT_KEY_PATTERN = /^[A-ZА-ЯІЇЄҐ][A-ZА-ЯІЇЄҐ0-9]{1,9}$/;
/** «ПВ-214» — the key of the project and the number of the issue in it. */
export const ISSUE_REF_PATTERN = /^([A-ZА-ЯІЇЄҐ][A-ZА-ЯІЇЄҐ0-9]{1,9})-(\d{1,7})$/;
export const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/** The colours a project or a card cover can take (the palette of the mocks). */
export const PALETTE = ['#8a4b1c', '#1f6f6a', '#2f5a84', '#4f5f37', '#5d4a86', '#9a6a12', '#b42318', '#3e4339'];

/** The roles of the portal that may change any project of their legal entity (not only the lead). */
export const MANAGER_ROLES = ['ADMIN', 'ENTITY_ADMIN', 'DIRECTOR'];

/** A finished card stays on the board this long, then only the search finds it (as on a Jira Kanban board). */
export const DONE_VISIBLE_DAYS = 30;
/** The limits of one board: columns and cards per column shown. */
export const MAX_COLUMNS = 12;
export const MAX_CARDS_PER_COLUMN = 300;

export interface ColumnTemplate {
  name: string;
  category: ColumnCategory;
  wipLimit?: number;
}

export interface ProjectTemplate {
  id: string;
  type: ProjectType;
  columns: ColumnTemplate[];
}

/** «Створити з шаблону»: the type and the columns a new project starts with. */
export const TEMPLATES: Record<string, ProjectTemplate> = {
  scrum: {
    id: 'scrum',
    type: 'scrum',
    columns: [
      { name: 'До виконання', category: 'todo' },
      { name: 'У роботі', category: 'progress' },
      { name: 'На перевірці', category: 'progress' },
      { name: 'Готово', category: 'done' },
    ],
  },
  support: {
    id: 'support',
    type: 'kanban',
    columns: [
      { name: 'Нові звернення', category: 'todo' },
      { name: 'У роботі', category: 'progress', wipLimit: 15 },
      { name: 'Чекаємо відповіді', category: 'progress' },
      { name: 'Вирішено', category: 'done' },
    ],
  },
  launch: {
    id: 'launch',
    type: 'scrum',
    columns: [
      { name: 'Ідеї', category: 'todo' },
      { name: 'Аналіз', category: 'progress' },
      { name: 'Розробка', category: 'progress', wipLimit: 6 },
      { name: 'Тестування', category: 'progress' },
      { name: 'Випущено', category: 'done' },
    ],
  },
  onboarding: {
    id: 'onboarding',
    type: 'list',
    columns: [
      { name: 'Перший день', category: 'todo' },
      { name: 'Перший тиждень', category: 'progress' },
      { name: 'Перший місяць', category: 'progress' },
      { name: 'Готово', category: 'done' },
    ],
  },
  kanban: {
    id: 'kanban',
    type: 'kanban',
    columns: [
      { name: 'Черга', category: 'todo' },
      { name: 'У роботі', category: 'progress', wipLimit: 5 },
      { name: 'Перевірка', category: 'progress', wipLimit: 3 },
      { name: 'Готово', category: 'done' },
    ],
  },
  list: {
    id: 'list',
    type: 'list',
    columns: [
      { name: 'Зробити', category: 'todo' },
      { name: 'Робимо', category: 'progress' },
      { name: 'Зроблено', category: 'done' },
    ],
  },
  // ── audit and accounting: a project is a client ──────────────────────────────────────────────────────────────
  'audit-client': {
    id: 'audit-client',
    type: 'kanban',
    columns: [
      { name: 'Заплановано', category: 'todo' },
      { name: 'Планування й ризики', category: 'progress' },
      { name: 'Процедури', category: 'progress' },
      { name: 'Перевірка менеджером', category: 'progress' },
      { name: 'Звіт клієнту', category: 'progress' },
      { name: 'Завершено', category: 'done' },
    ],
  },
  'audit-books': {
    id: 'audit-books',
    type: 'kanban',
    columns: [
      { name: 'Чекаємо документи', category: 'todo' },
      { name: 'Обробка', category: 'progress' },
      { name: 'Звітність готується', category: 'progress' },
      { name: 'Подано', category: 'done' },
    ],
  },
  // ── a law firm ───────────────────────────────────────────────────────────────────────────────────────────────
  'legal-cases': {
    id: 'legal-cases',
    type: 'kanban',
    columns: [
      { name: 'Нові звернення', category: 'todo' },
      { name: 'Аналіз', category: 'progress' },
      { name: 'Підготовка документів', category: 'progress' },
      { name: 'У суді / органі', category: 'progress' },
      { name: 'Чекаємо рішення', category: 'progress' },
      { name: 'Закрито', category: 'done' },
    ],
  },
  'legal-contracts': {
    id: 'legal-contracts',
    type: 'kanban',
    columns: [
      { name: 'Запит', category: 'todo' },
      { name: 'Чернетка', category: 'progress' },
      { name: 'Погодження', category: 'progress' },
      { name: 'Підписано', category: 'done' },
    ],
  },
  // ── any other business ───────────────────────────────────────────────────────────────────────────────────────
  'general-board': {
    id: 'general-board',
    type: 'kanban',
    columns: [
      { name: 'Заплановано', category: 'todo' },
      { name: 'У роботі', category: 'progress' },
      { name: 'На погодженні', category: 'progress' },
      { name: 'Готово', category: 'done' },
    ],
  },
  'general-initiative': {
    id: 'general-initiative',
    type: 'kanban',
    columns: [
      { name: 'Ідеї', category: 'todo' },
      { name: 'Підготовка', category: 'progress' },
      { name: 'Виконання', category: 'progress' },
      { name: 'Підсумки', category: 'done' },
    ],
  },
};

/** The template of a project type when none is named. */
export const DEFAULT_TEMPLATE: Record<ProjectType, string> = { scrum: 'scrum', kanban: 'kanban', list: 'list' };
