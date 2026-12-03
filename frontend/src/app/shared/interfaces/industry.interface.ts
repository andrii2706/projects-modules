import type { IssueType, ProjectType, TemplateOption } from './project.interface';

/** How a company works with projects (the same list as the API). */
export type Industry = 'it' | 'audit' | 'legal' | 'general';

/**
 * The words of the module for one industry. IT keeps the words of Scrum and Jira; an audit firm, a law firm or
 * any other business — its own: no epics, sprints, story points, WIP. The data is the same under any words.
 */
export interface Vocabulary {
  /** «Аудит і бухоблік» — on the settings page. */
  title: string;
  description: string;
  /** What a project is here — said where a project is created. */
  projectIs: string;
  /** Examples of projects of this industry (the hints of the empty pages and of «Новий проєкт»). */
  examples: string[];
  /** The kinds of the cards (nominative singular / plural). */
  types: Record<IssueType, string>;
  typesPlural: Record<IssueType, string>;
  /** The card that holds the others — the field «Епік» / «Робота» / «Справа». */
  parent: string;
  /** «Без епіку». */
  noParent: string;
  /** «Задачі епіку» — the cards inside the parent. */
  parentChildren: string;
  /** «Нова задача епіку». */
  parentNewChild: string;
  /** The kinds of the projects. */
  projectTypes: Record<ProjectType, string>;
  /** The kinds a new project may take (IT — all three; others — no Scrum). */
  newProjectTypes: ProjectType[];
  /** Story points are a thing here (Scrum). */
  points: boolean;
  /** «Ліміт WIP» — the limit of the cards of a column. */
  limit: string;
  /** «Створити з шаблону». */
  templates: TemplateOption[];
}

/** One choice of the settings page. */
export interface IndustryChoice {
  id: Industry;
  words: Vocabulary;
}
