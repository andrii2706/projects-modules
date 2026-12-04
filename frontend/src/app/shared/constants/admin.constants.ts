import type { SelectOption } from '@mr/ui';
import type {
  AdminColumn,
  AdminUserStatus,
  CompanyOffer,
  CompanyPayment,
  StateBadge,
} from '../interfaces/admin.interface';

export const ADMIN_ROLE = 'ADMIN';

/** The header a request of the main administrator names a company by (he has none of his own). */
export const COMPANY_HEADER = 'X-Company-Id';
/** The company the main administrator chose on the pages of one company — kept for the tab. */
export const COMPANY_SCOPE_STORAGE = 'mr_projects_company';
/** The 409 of a page of one company asked without naming it. */
export const COMPANY_REQUIRED = 'COMPANY_REQUIRED';

/** The requests that never name a company: the session, the pages of the main administrator, «Оплати модуля». */
export const UNSCOPED_API = /^\/?api\/(auth|admin|billing\/vendor|portal)(\/|$)/;
/** «api/projects/ПВ/…», «api/issues/ПВ-12/…» — the project the request is about. */
export const PROJECT_API = /^\/?api\/(projects|issues)\/([^/?]+)/;

export const ADMIN_USERS_PAGE = 25;
export const ADMIN_ACTIVITY_LIMIT = 100;

/** The roles the main administrator gives. */
export const ADMIN_ROLE_ITEMS: SelectOption[] = [
  { value: 'HR', label: 'Працівник', hint: 'Працює в проєктах, куди його додали' },
  { value: 'DIRECTOR', label: 'Директор', hint: 'Усі проєкти компанії й доступ до модуля' },
  { value: 'ENTITY_ADMIN', label: 'Адміністратор юрособи', hint: 'Усе, що директор' },
  { value: 'ADMIN', label: 'Головний адміністратор', hint: 'Усі компанії й облікові записи' },
];

export const USER_STATUS_ITEMS: SelectOption[] = [
  { value: 'active', label: 'Активні' },
  { value: 'blocked', label: 'Заблоковані' },
  { value: 'locked', label: 'Вхід тимчасово заблоковано' },
  { value: 'nomfa', label: 'Без коду з телефону' },
  { value: 'temporary', label: 'З тимчасовим паролем' },
];

export const STATUS_LABELS: Record<AdminUserStatus, string> = {
  active: 'активний',
  blocked: 'заблокований',
  locked: 'вхід тимчасово заблоковано',
  nomfa: 'код ще не налаштовано',
  temporary: 'тимчасовий пароль',
};

export const PAYMENT_BADGES: Record<CompanyPayment, StateBadge> = {
  PAID: { text: 'оплачено', tone: 'ok' },
  TRIAL: { text: 'пробний період', tone: 'brand' },
  UNPAID: { text: 'не оплачено', tone: 'danger' },
  NOT_REQUIRED: { text: 'через портал', tone: 'muted' },
};

export const OFFER_BADGES: Record<CompanyOffer, StateBadge> = {
  SIGNED: { text: 'підписано', tone: 'ok' },
  WAITING: { text: 'очікує КЕП', tone: 'warning' },
  NOT_REQUIRED: { text: 'не потрібна', tone: 'muted' },
};

/** The classes of a badge by its tone (the colours of the theme, light and dark). */
export const BADGE_TONES: Record<StateBadge['tone'], string> = {
  ok: 'bg-ok/10 text-ok',
  warning: 'bg-warning/12 text-warning',
  danger: 'bg-danger/10 text-danger',
  muted: 'bg-sunken text-muted',
  brand: 'bg-brand-100 text-brand-700',
};

export const INDUSTRY_ITEMS: SelectOption[] = [
  { value: 'it', label: 'IT і розробка' },
  { value: 'audit', label: 'Аудит' },
  { value: 'legal', label: 'Юридична фірма' },
  { value: 'general', label: 'Інший бізнес' },
];

export const SOURCE_LABELS: Record<string, string> = {
  self: 'зареєструвалась сама',
  portal: 'з порталу',
};

/** The compact headers of «Компанії»: short in the table, the full text on hover. */
export const COMPANY_COLUMNS: Record<string, AdminColumn> = {
  company: { short: 'Компанія', full: 'Назва компанії та код ЄДРПОУ' },
  head: { short: 'Керівник', full: 'Керівник компанії в модулі: ім’я та email' },
  users: { short: 'Люди', full: 'Облікових записів у компанії' },
  projects: { short: 'Проєкти', full: 'Відкритих (не архівних) проєктів' },
  issues: { short: 'Задачі', full: 'Незавершених задач у відкритих проєктах' },
  activity: { short: 'Активність', full: 'Остання дія в журналі компанії' },
  payment: { short: 'Оплата', full: 'Стан оплати модуля та до якого дня' },
  offer: { short: 'Оферта', full: 'Публічна оферта: підписана керівником КЕП чинна редакція' },
};

export const USER_COLUMNS: Record<string, AdminColumn> = {
  user: { short: 'Користувач', full: 'Ім’я та email для входу' },
  company: { short: 'Компанія', full: 'Компанія облікового запису (головний адміністратор — усі)' },
  role: { short: 'Роль', full: 'Роль у модулі' },
  state: { short: 'Стан', full: 'Чи активний, чи заблоковано вхід, чи налаштовано код з телефону' },
  signIn: { short: 'Вхід', full: 'Останній вхід у модуль' },
};

/** The entries of the journal in words (the names of the actions of the API). */
export const ACTION_LABELS: Record<string, string> = {
  SIGN_IN: 'Вхід',
  LOGIN_PASSWORD: 'Пароль прийнято',
  MFA_ENABLE: 'Налаштовано код з телефону',
  PASSWORD_CHANGE: 'Змінено пароль',
  SUPPORT_ACCESS: 'Сервісний доступ',
  ADMIN_CREATE: 'Створено головного адміністратора',
  ADMIN_ENTER: 'Адміністратор відкрив компанію',
  ADMIN_USER_CREATE: 'Створено обліковий запис',
  ADMIN_USER_UPDATE: 'Змінено обліковий запис',
  ADMIN_USER_BLOCK: 'Заблоковано обліковий запис',
  ADMIN_USER_UNBLOCK: 'Розблоковано обліковий запис',
  ADMIN_USER_UNLOCK: 'Знято блокування входу',
  ADMIN_USER_RESET_2FA: 'Скинуто код з телефону',
  ADMIN_USER_RESET_PASSWORD: 'Видано тимчасовий пароль',
  ADMIN_COMPANY_UPDATE: 'Змінено реквізити компанії',
  ACCESS_INVITE: 'Запрошення',
  ACCESS_REVOKE: 'Скасовано запрошення',
  ACCESS_ACCEPT: 'Прийнято запрошення',
  ACCESS_UPDATE: 'Змінено доступ',
  PORTAL_LINK: 'Прив’язано до порталу',
  COMPANY_INDUSTRY: 'Змінено напрям компанії',
  BILLING_REQUIRED: 'Змінено спосіб оплати',
  CREATE: 'Створено',
  UPDATE: 'Змінено',
  DELETE: 'Видалено',
};

export const ENTITY_LABELS: Record<string, string> = {
  account: 'обліковий запис',
  legal_entity: 'компанія',
  invitation: 'запрошення',
  project: 'проєкт',
  issue: 'задача',
  invoice: 'рахунок',
};
