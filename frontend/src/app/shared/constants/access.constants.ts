import type { CompanyRole } from '../interfaces/access.interface';
import type { SelectOption } from '@mr/ui';

/** The roles a lead gives in «Доступ». */
export const MEMBER_ROLE_ITEMS: SelectOption[] = [
  { value: 'member', label: 'Учасник', hint: 'Створює й змінює задачі' },
  { value: 'viewer', label: 'Спостерігач', hint: 'Бачить задачі й коментує' },
];

/** «Що може кожна роль»: [what, lead, member, viewer]. */
export const ROLE_MATRIX: readonly [string, boolean, boolean, boolean][] = [
  ['Бачити дошку й задачі', true, true, true],
  ['Коментувати', true, true, true],
  ['Створювати й змінювати задачі', true, true, false],
  ['Перетягувати картки', true, true, false],
  ['Колонки, мітки, налаштування', true, false, false],
  ['Додавати людей і змінювати ролі', true, false, false],
  ['Дашборд і підсумок на пошту', true, false, false],
];

// «Доступ» to the module (the people of the company), not to one project

/** Who of the company manages the access to the whole module (invites, changes roles, switches off). */
export const ACCESS_MANAGER_ROLES: readonly string[] = ['ENTITY_ADMIN', 'DIRECTOR'];

/** The roles a head of the company gives, with what each may do. */
export const COMPANY_ROLE_ITEMS: readonly { value: CompanyRole; label: string; hint: string }[] = [
  { value: 'HR', label: 'Працівник', hint: 'Працює в проєктах, куди його додали' },
  { value: 'DIRECTOR', label: 'Директор', hint: 'Усі проєкти компанії й доступ до модуля' },
  { value: 'ENTITY_ADMIN', label: 'Адміністратор юрособи', hint: 'Усе, що директор' },
];

export const ROLE_LABELS: Record<string, string> = {
  HR: 'Працівник',
  DIRECTOR: 'Директор',
  ENTITY_ADMIN: 'Адміністратор юрособи',
  ADMIN: 'Головний адміністратор',
};

/** Why the entrance from the portal was refused (?reason= of the sign-in page). */
export const ENTRANCE_REFUSAL_TEXT: Record<string, string> = {
  sso: 'Посилання для входу застаріло або вже використане. Відкрийте модуль з порталу ще раз.',
  'no-access':
    'У вас ще немає доступу до цього модуля. Попросіть керівника вашої компанії запросити вас на сторінці «Доступ» — з тим самим email, що на порталі.',
  inactive: 'Ваш доступ до модуля вимкнено. Зверніться до керівника вашої компанії.',
  company:
    'Ваш обліковий запис у модулі — в іншій компанії, ніж на порталі. Увійдіть у модуль своїм паролем або відкрийте його з порталу від імені тієї компанії, куди вас запросили.',
  support:
    'Головний адміністратор заходить у модуль лише через сервісний доступ: на порталі вкажіть компанію й підставу.',
};

/** How long an invitation waits — told next to the form. */
export const INVITATION_DAYS = 14;
