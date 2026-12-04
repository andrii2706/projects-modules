/** The answers of the API — the same shapes as backend/src/shared/interfaces/project.interface.ts. */
/** Scrum — sprints and story points; Kanban — a flow with WIP limits; list — plain lists of cards (Trello). */
export type ProjectType = 'scrum' | 'kanban' | 'list';
/** A role in a project given by its lead: works with the issues, or only looks and comments. */
export type MemberRole = 'member' | 'viewer';
/**
 * What the signed-in person may do in a project: `manager` — a manager of the legal entity, `lead` — the lead
 * (or the author) of the project, `member` or `viewer` — as the lead added them.
 */
export type ProjectRole = 'manager' | 'lead' | MemberRole;
/** What a column means for the issue: not started, in progress, finished. */
export type ColumnCategory = 'todo' | 'progress' | 'done';
export type IssueType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';
export type IssuePriority = 'highest' | 'high' | 'medium' | 'low' | 'lowest';

/** An account of the legal entity as other people see it (the assignee, the lead, the author). */
export interface PersonRef {
  id: string;
  fullName: string;
}

export interface PersonItem extends PersonRef {
  email: string;
}

/** GET /api/projects */
/** A company as a list names it. */
export interface CompanyRef {
  id: string;
  name: string;
}

export interface ProjectListItem {
  id: string;
  key: string;
  name: string;
  type: ProjectType;
  color: string;
  lead: PersonRef | null;
  starred: boolean;
  openIssues: number;
  inProgress: number;
  /** The sum of the WIP limits of its columns (Kanban), null — none. */
  wipLimit: number | null;
  updatedAt: string;
  archived: boolean;
  /** May create issues in it (not a viewer). */
  canEdit: boolean;
  /** The deadline — Kyiv wall time; the hour may be absent. */
  deadlineDate: string | null;
  deadlineTime: string | null;
  /** Finished, 0–100: by the hours when estimated, otherwise by the issues. */
  progress: number;
  /** Whose project it is — for the main administrator (he sees every company); null for the others. */
  company?: CompanyRef | null;
}

export interface BoardColumnView {
  id: string;
  name: string;
  category: ColumnCategory;
  position: number;
  wipLimit: number | null;
}

/** GET /api/projects/:key */
export interface ProjectView {
  id: string;
  key: string;
  name: string;
  type: ProjectType;
  description: string;
  color: string;
  lead: PersonRef | null;
  starred: boolean;
  archived: boolean;
  columns: BoardColumnView[];
  /** May change the settings and the columns: the lead or a manager of the legal entity. */
  canManage: boolean;
  /** May create and change issues (not a viewer). */
  canEdit: boolean;
  myRole: ProjectRole;
  labels: string[];
  startDate: string | null;
  startTime: string | null;
  deadlineDate: string | null;
  deadlineTime: string | null;
  /** Reminders: so many days before the deadline. */
  remindDays: number[];
  progress: number;
}

/** A person in the access list of a project. */
export interface ProjectMemberView {
  id: string;
  fullName: string;
  email: string;
  /** `lead` — the lead of the project (set in «Загальні»); others — their role here. */
  role: 'lead' | MemberRole;
  addedAt: string | null;
}

/** GET api/projects/:key/members — the members and who else of the company may be added. */
export interface ProjectMembersView {
  members: ProjectMemberView[];
  /** Colleagues with the module who are not members yet. */
  candidates: PersonItem[];
}

/** A card on the board. */
export interface IssueCard {
  id: string;
  key: string;
  number: number;
  type: IssueType;
  title: string;
  priority: IssuePriority;
  assignee: PersonRef | null;
  labels: string[];
  storyPoints: number | null;
  dueDate: string | null;
  /** «18:00» — the hour of the due date; null — the end of the day. */
  dueTime: string | null;
  cover: string | null;
  checklist: { done: number; total: number };
  /** The issue of a subtask (and the epic of a story): the lanes of the board. */
  parentKey: string | null;
  /** How many subtasks (a story, a task, a bug) or issues (an epic) it has. */
  childCount: number;
  /** How many of them are finished (in a column «Готово») — the progress of the subtasks on the card (Jira). */
  childDone: number;
  comments: number;
  epic: { key: string; title: string } | null;
  columnId: string;
  rank: number;
}

export interface BoardColumnCards extends BoardColumnView {
  cards: IssueCard[];
  /** Finished cards older than DONE_VISIBLE_DAYS — not shown on the board. */
  hidden: number;
}

/** GET /api/projects/:key/board */
export interface BoardView {
  project: ProjectView;
  columns: BoardColumnCards[];
  people: PersonRef[];
  epics: { id: string; key: string; title: string }[];
}

export interface CommentView {
  id: string;
  author: PersonRef | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  mine: boolean;
}

export interface ChecklistItemView {
  id: string;
  text: string;
  done: boolean;
  position: number;
}

export interface IssueEventView {
  id: string;
  actor: PersonRef | null;
  kind: string;
  field: string | null;
  from: string | null;
  to: string | null;
  at: string;
}

/** Minutes: the estimate, the time logged, what is left (null — not estimated). */
export interface TimeFigures {
  estimate: number | null;
  spent: number;
  remaining: number | null;
}

/** «Облік часу» of an issue: itself, its child issues and both together. */
export interface TimeTracking {
  own: TimeFigures;
  children: TimeFigures;
  total: TimeFigures;
}

/** A child issue in «Дочірні задачі». */
export interface ChildIssue {
  key: string;
  title: string;
  type: IssueType;
  done: boolean;
  status: string;
  category: ColumnCategory;
  priority: IssuePriority;
  assignee: PersonRef | null;
  storyPoints: number | null;
  time: TimeFigures;
}

/** A record of time spent. */
export interface WorklogView {
  id: string;
  issueKey: string;
  issueTitle: string;
  author: PersonRef | null;
  /** Kyiv wall time of the start. */
  date: string;
  time: string;
  minutes: number;
  comment: string;
  /** The author (within 30 days) or the lead of the project. */
  canEdit: boolean;
  createdAt: string;
}

/** GET/POST api/issues/:ref/worklogs */
export interface WorklogsView {
  items: WorklogView[];
  tracking: TimeTracking;
}

/** GET /api/issues/:ref */
export interface IssueView extends IssueCard {
  description: string;
  reporter: PersonRef | null;
  parent: { key: string; title: string; type: IssueType } | null;
  /** The epic above the parent of a subtask — the breadcrumbs epic → story → subtask. */
  grandparent: { key: string; title: string; type: IssueType } | null;
  children: ChildIssue[];
  startDate: string | null;
  startTime: string | null;
  estimateMinutes: number | null;
  /** «Залишилось» set by hand; null — counted. */
  remainingMinutes: number | null;
  tracking: TimeTracking;
  column: BoardColumnView;
  project: { key: string; name: string; type: ProjectType; color: string; archived: boolean };
  columns: BoardColumnView[];
  comments: number;
  commentList: CommentView[];
  checklistItems: ChecklistItemView[];
  history: IssueEventView[];
  /** The epics of the project — for the field «Епік». */
  epics: { key: string; title: string }[];
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  canDelete: boolean;
  /** May change the issue (not a viewer of the project, not an archive). */
  canEdit: boolean;
  /** Who may take the issue — for the field «Виконавець». */
  assignees: PersonRef[];
  /** Who gets the letters about the issue. */
  watchers: PersonRef[];
  watching: boolean;
}

/** An issue in «Мені призначено». */
export interface MyIssueItem {
  key: string;
  title: string;
  type: IssueType;
  priority: IssuePriority;
  status: string;
  category: ColumnCategory;
  dueDate: string | null;
  projectColor: string;
}

/** A line of «Сповіщення»: what someone else did with my issue. */
export interface ActivityItem {
  id: string;
  actor: PersonRef | null;
  issueKey: string;
  issueTitle: string;
  kind: string;
  field: string | null;
  to: string | null;
  at: string;
}

/** GET /api/home */
export interface HomeView {
  recent: ProjectListItem[];
  assigned: MyIssueItem[];
  assignedTotal: number;
  activity: ActivityItem[];
}

/** A line of the Gantt chart: a project, an epic, a story / task / bug or a subtask. */
export interface GanttIssue {
  key: string;
  parentKey: string | null;
  type: IssueType;
  title: string;
  assignee: PersonRef | null;
  status: string;
  category: ColumnCategory;
  /** The bar: from the start (or the creation) to the due date (or the deadline of the project). */
  start: string;
  end: string | null;
  /** The dates were set by hand (not taken from the creation or the project). */
  startSet: boolean;
  endSet: boolean;
  startTime: string | null;
  dueTime: string | null;
  progress: number;
  storyPoints: number | null;
  time: TimeFigures;
  overdue: boolean;
}

export interface GanttProject {
  key: string;
  name: string;
  color: string;
  lead: PersonRef | null;
  start: string;
  startTime: string | null;
  deadlineDate: string | null;
  deadlineTime: string | null;
  progress: number;
  overdue: boolean;
  /** May move the bars (change the dates of the issues). */
  canEdit: boolean;
  issues: GanttIssue[];
}

/** The load of a person: minutes planned by day against the norm. */
export interface WorkloadPerson {
  id: string;
  fullName: string;
  weekHours: number;
  /** «YYYY-MM-DD» → minutes. */
  days: Record<string, number>;
  /** Logged by day in the period. */
  logged: Record<string, number>;
}

/** GET /api/workload */
export interface WorkloadView {
  from: string;
  to: string;
  today: string;
  projects: GanttProject[];
  people: WorkloadPerson[];
  /** May change the weekly norm of the people (a manager of the legal entity). */
  canEditNorms: boolean;
}

/** A template of «Створити з шаблону». */
export interface TemplateOption {
  id: string;
  name: string;
  description: string;
  type: ProjectType;
  color: string;
}

/** A lane of the board grouped by story: the story (task, bug) and how many of its subtasks are shown. */
export interface BoardLane {
  /** The key of the parent; '' — «Інші задачі». */
  key: string;
  title: string;
  parent: {
    key: string;
    title: string;
    type: IssueType;
    status: string;
    category: ColumnCategory;
    assignee: string | null;
  } | null;
  count: number;
  /** How many subtasks of the lane are finished. */
  done: number;
}

/** «Групувати» on the board: none — the columns as they are; stories — a lane of each story with its subtasks. */
export type BoardGroup = 'none' | 'stories';

/** A quick filter of the board (Jira). */
export type QuickFilter = 'mine' | 'bugs' | 'week' | 'unassigned';

export interface CreateProjectForm {
  name: string;
  key: string;
  template: string;
  description: string;
  color: string;
}

export interface CreateIssueForm {
  title: string;
  type?: IssueType;
  columnId?: string;
  top?: boolean;
  priority?: IssuePriority;
  assigneeId?: string | null;
  parentKey?: string | null;
  description?: string;
  labels?: string[];
  dueDate?: string | null;
  dueTime?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  storyPoints?: number | null;
  estimateMinutes?: number | null;
}

/** What the window «Створити задачу» opens with: the project and the column it was opened from. */
export interface IssueCreateRequest {
  projectKey: string | null;
  columnId: string | null;
  /** «+» at the top of a column — the card goes to the top. */
  top?: boolean;
  /** «Додати дочірню задачу»: the parent and the type of the new issue. */
  parentKey?: string | null;
  type?: IssueType;
}

/** PATCH api/issues/:ref — only what changes. */
export interface IssueChanges {
  title?: string;
  type?: IssueType;
  priority?: IssuePriority;
  assigneeId?: string | null;
  description?: string | null;
  labels?: string[];
  storyPoints?: number | null;
  dueDate?: string | null;
  dueTime?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  estimateMinutes?: number | null;
  remainingMinutes?: number | null;
  cover?: string | null;
  parentKey?: string | null;
}

/** POST api/issues/:ref/worklogs */
export interface WorklogForm {
  minutes: number;
  date: string;
  time: string;
  comment?: string;
  remainingMinutes?: number;
}

export interface ProjectChanges {
  name?: string;
  description?: string | null;
  color?: string;
  leadId?: string | null;
  archived?: boolean;
  startDate?: string | null;
  startTime?: string | null;
  deadlineDate?: string | null;
  deadlineTime?: string | null;
  remindDays?: number[];
}

export interface ColumnChanges {
  name?: string;
  category?: ColumnCategory;
  wipLimit?: number | null;
  position?: number;
}

/** GET api/company — the company and how it works with projects. */
export interface CompanyView {
  name: string;
  edrpou: string;
  industry: string;
  industryChosen: boolean;
}
