import type { IssueType, ProjectType } from '../shared/interfaces/project.interface.js';

/**
 * How a company works with projects — the words of the module follow it. IT (web development, SMM) keeps the words
 * of Scrum and Jira; an audit firm, a law firm or any other business sees its own words: no epics, sprints, story
 * points. The same data under different names: switching the industry renames, never changes anything stored.
 */
export const INDUSTRIES = ['it', 'audit', 'legal', 'general'] as const;
export type Industry = (typeof INDUSTRIES)[number];
/** Not chosen yet — the neutral words. */
export const DEFAULT_INDUSTRY: Industry = 'general';

export interface Vocabulary {
  /** The kinds of the issues, as a person names them (the nominative case). */
  types: Record<IssueType, string>;
  /** The kinds of the projects. */
  projectTypes: Record<ProjectType, string>;
  /** Story points are a thing of this industry (Scrum). */
  points: boolean;
}

export const VOCABULARY: Record<Industry, Vocabulary> = {
  it: {
    types: { epic: 'Епік', story: 'Історія', task: 'Задача', bug: 'Помилка', subtask: 'Підзадача' },
    projectTypes: { scrum: 'Scrum', kanban: 'Kanban', list: 'Список' },
    points: true,
  },
  audit: {
    types: { epic: 'Робота', story: 'Ділянка', task: 'Задача', bug: 'Зауваження', subtask: 'Крок' },
    projectTypes: { scrum: 'Етапи з плануванням', kanban: 'Дошка етапів', list: 'Список' },
    points: false,
  },
  legal: {
    types: { epic: 'Справа', story: 'Етап', task: 'Задача', bug: 'Ризик', subtask: 'Крок' },
    projectTypes: { scrum: 'Етапи з плануванням', kanban: 'Дошка етапів', list: 'Список' },
    points: false,
  },
  general: {
    types: { epic: 'Напрям', story: 'Результат', task: 'Задача', bug: 'Проблема', subtask: 'Підзадача' },
    projectTypes: { scrum: 'Етапи з плануванням', kanban: 'Дошка етапів', list: 'Список' },
    points: false,
  },
};

export const isIndustry = (v: unknown): v is Industry =>
  typeof v === 'string' && (INDUSTRIES as readonly string[]).includes(v);

/** The words of a company (null / unknown — the neutral ones). */
export const vocabularyOf = (industry: string | null | undefined): Vocabulary =>
  VOCABULARY[isIndustry(industry) ? industry : DEFAULT_INDUSTRY];
