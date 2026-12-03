import type { Industry, Vocabulary } from '../interfaces/industry.interface';

/** Not chosen yet — the neutral words (the API says the same). */
export const DEFAULT_INDUSTRY: Industry = 'general';
export const INDUSTRIES: readonly Industry[] = ['general', 'audit', 'legal', 'it'];

const NO_SCRUM_TYPES = {
  scrum: 'Етапи з плануванням',
  kanban: 'Дошка етапів',
  list: 'Список',
} as const;

export const VOCABULARY: Record<Industry, Vocabulary> = {
  it: {
    title: 'IT, веброзробка, SMM',
    description: 'Scrum і Kanban, спринти, епіки й історії, оцінки в story points — як у Jira.',
    projectIs: 'Проєкт — продукт, сайт, клієнтський застосунок або рекламна кампанія.',
    examples: [
      'Сайт інтернет-магазину',
      'Мобільний застосунок',
      'SMM клієнта «Кав’ярня Ранок»',
      'Підтримка користувачів',
    ],
    types: { epic: 'Епік', story: 'Історія', task: 'Задача', bug: 'Помилка', subtask: 'Підзадача' },
    typesPlural: {
      epic: 'Епіки',
      story: 'Історії',
      task: 'Задачі',
      bug: 'Помилки',
      subtask: 'Підзадачі',
    },
    parent: 'Епік',
    noParent: 'Без епіку',
    parentChildren: 'Задачі епіку',
    parentNewChild: 'Нова задача епіку',
    projectTypes: { scrum: 'Scrum', kanban: 'Kanban', list: 'Список' },
    newProjectTypes: ['scrum', 'kanban', 'list'],
    points: true,
    limit: 'Ліміт WIP',
    templates: [
      {
        id: 'scrum',
        name: 'Scrum',
        description: 'Беклог, спринти, оцінки в поінтах, діаграма згоряння',
        type: 'scrum',
        color: '#8a4b1c',
      },
      {
        id: 'support',
        name: 'Kanban підтримки',
        description: 'Колонки з лімітами WIP, черга звернень',
        type: 'kanban',
        color: '#1f6f6a',
      },
      {
        id: 'launch',
        name: 'Запуск продукту',
        description: 'Від ідеї до релізу: аналіз, розробка, тестування',
        type: 'scrum',
        color: '#2f5a84',
      },
      {
        id: 'onboarding',
        name: 'Онбординг',
        description: 'Простий список карток з чек-листами й термінами',
        type: 'list',
        color: '#5d4a86',
      },
      {
        id: 'kanban',
        name: 'Kanban',
        description: 'Черга, робота з лімітами, перевірка, готово',
        type: 'kanban',
        color: '#4f5f37',
      },
      {
        id: 'list',
        name: 'Простий список',
        description: 'Як дошка Trello: зробити, робимо, зроблено',
        type: 'list',
        color: '#9a6a12',
      },
    ],
  },
  audit: {
    title: 'Аудит і бухоблік',
    description:
      'Проєкт — клієнт. У ньому роботи за роками й послугами, ділянки перевірки, процедури й зауваження.',
    projectIs:
      'Проєкт — це клієнт. Усередині — роботи для нього (аудит за рік, податкова перевірка, бухоблік), а в кожній роботі — ділянки, процедури й зауваження.',
    examples: [
      'ТОВ «Альфа» — аудит і супровід',
      'ФОП Петренко — бухоблік',
      'ПрАТ «Будсервіс» — обов’язковий аудит',
    ],
    types: { epic: 'Робота', story: 'Ділянка', task: 'Задача', bug: 'Зауваження', subtask: 'Крок' },
    typesPlural: {
      epic: 'Роботи',
      story: 'Ділянки',
      task: 'Задачі',
      bug: 'Зауваження',
      subtask: 'Кроки',
    },
    parent: 'Робота',
    noParent: 'Без роботи',
    parentChildren: 'Склад роботи',
    parentNewChild: 'Нова картка роботи',
    projectTypes: NO_SCRUM_TYPES,
    newProjectTypes: ['kanban', 'list'],
    points: false,
    limit: 'Ліміт карток',
    templates: [
      {
        id: 'audit-client',
        name: 'Клієнт аудиту',
        description:
          'Від планування й оцінки ризиків до процедур, перевірки менеджером і звіту клієнту',
        type: 'kanban',
        color: '#2f5a84',
      },
      {
        id: 'audit-books',
        name: 'Бухоблік клієнта',
        description: 'Щомісячний супровід: документи, обробка, звітність, подання',
        type: 'kanban',
        color: '#1f6f6a',
      },
      {
        id: 'onboarding',
        name: 'Новий клієнт',
        description: 'Список кроків прийняття клієнта: договір, доступи, документи',
        type: 'list',
        color: '#5d4a86',
      },
      {
        id: 'list',
        name: 'Простий список',
        description: 'Зробити, робимо, зроблено',
        type: 'list',
        color: '#9a6a12',
      },
    ],
  },
  legal: {
    title: 'Юридична практика',
    description:
      'Проєкт — клієнт або напрям практики. У ньому справи, етапи, задачі й ризики зі строками.',
    projectIs:
      'Проєкт — це клієнт або напрям практики. Усередині — справи, у кожній справі — етапи, задачі й ризики зі строками.',
    examples: ['ТОВ «Альфа» — супровід', 'Судові спори', 'Договірна робота', 'Реєстраційні дії'],
    types: { epic: 'Справа', story: 'Етап', task: 'Задача', bug: 'Ризик', subtask: 'Крок' },
    typesPlural: {
      epic: 'Справи',
      story: 'Етапи',
      task: 'Задачі',
      bug: 'Ризики',
      subtask: 'Кроки',
    },
    parent: 'Справа',
    noParent: 'Без справи',
    parentChildren: 'Склад справи',
    parentNewChild: 'Нова картка справи',
    projectTypes: NO_SCRUM_TYPES,
    newProjectTypes: ['kanban', 'list'],
    points: false,
    limit: 'Ліміт карток',
    templates: [
      {
        id: 'legal-cases',
        name: 'Судові справи',
        description: 'Звернення, аналіз, документи, суд чи орган, рішення',
        type: 'kanban',
        color: '#5d4a86',
      },
      {
        id: 'legal-contracts',
        name: 'Договірна робота',
        description: 'Запит, чернетка, погодження, підписано',
        type: 'kanban',
        color: '#2f5a84',
      },
      {
        id: 'onboarding',
        name: 'Новий клієнт',
        description: 'Список кроків: договір, довіреність, документи',
        type: 'list',
        color: '#1f6f6a',
      },
      {
        id: 'list',
        name: 'Простий список',
        description: 'Зробити, робимо, зроблено',
        type: 'list',
        color: '#9a6a12',
      },
    ],
  },
  general: {
    title: 'Інший бізнес',
    description: 'Прості слова: проєкт, напрям, задача. Дошки етапів і списки без ІТ-термінів.',
    projectIs:
      'Проєкт — будь-яка робота з результатом: відкриття філії, подія, закупівля, напрям роботи відділу.',
    examples: ['Відкриття нового магазину', 'Корпоратив до Нового року', 'Закупівля обладнання'],
    types: {
      epic: 'Напрям',
      story: 'Результат',
      task: 'Задача',
      bug: 'Проблема',
      subtask: 'Підзадача',
    },
    typesPlural: {
      epic: 'Напрями',
      story: 'Результати',
      task: 'Задачі',
      bug: 'Проблеми',
      subtask: 'Підзадачі',
    },
    parent: 'Напрям',
    noParent: 'Без напряму',
    parentChildren: 'Задачі напряму',
    parentNewChild: 'Нова задача напряму',
    projectTypes: NO_SCRUM_TYPES,
    newProjectTypes: ['kanban', 'list'],
    points: false,
    limit: 'Ліміт карток',
    templates: [
      {
        id: 'general-board',
        name: 'Робоча дошка',
        description: 'Заплановано, у роботі, на погодженні, готово',
        type: 'kanban',
        color: '#8a4b1c',
      },
      {
        id: 'general-initiative',
        name: 'Ініціатива',
        description: 'Від ідеї через підготовку й виконання до підсумків',
        type: 'kanban',
        color: '#4f5f37',
      },
      {
        id: 'onboarding',
        name: 'Онбординг',
        description: 'Список кроків з чек-листами й термінами',
        type: 'list',
        color: '#5d4a86',
      },
      {
        id: 'list',
        name: 'Простий список',
        description: 'Зробити, робимо, зроблено',
        type: 'list',
        color: '#9a6a12',
      },
    ],
  },
};

export const isIndustry = (v: unknown): v is Industry =>
  typeof v === 'string' && (INDUSTRIES as readonly string[]).includes(v);

export const vocabularyOf = (industry: string | null | undefined): Vocabulary =>
  VOCABULARY[isIndustry(industry) ? industry : DEFAULT_INDUSTRY];
