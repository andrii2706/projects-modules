import type { ColumnCategory, IssueType, PersonRef, ProjectType } from './project.interface';

/** A stage of a project: a column of its board and how many issues are in it now. */
export interface DashboardStage {
  id: string;
  name: string;
  category: ColumnCategory;
  count: number;
  wipLimit: number | null;
}

export interface DashboardProject {
  key: string;
  name: string;
  color: string;
  type: ProjectType;
  lead: PersonRef | null;
  stages: DashboardStage[];
  total: number;
  done: number;
  overdue: number;
}

/** A person: per project — how many of their issues are at each stage (in the order of `stages`). */
export interface DashboardPerson {
  id: string;
  fullName: string;
  byProject: Record<string, number[]>;
  /** Finished in the period. */
  done: number;
  overdue: number;
  lastActivityAt: string | null;
}

export interface DashboardKpi {
  done: number;
  /** Finished in the period before (as long) — to compare. */
  donePrev: number;
  inProgress: number;
  todo: number;
  unassigned: number;
  overdue: number;
  /** The median days from the start of work (the first move) to «Готово»; null — nothing finished. */
  cycleDays: number | null;
}

export type DashboardAlertKind = 'overdue' | 'stale' | 'unassigned' | 'idle' | 'wip';

export interface DashboardAlert {
  kind: DashboardAlertKind;
  projectKey: string;
  /** An issue (overdue, stale). */
  issueKey?: string;
  issueType?: IssueType;
  person?: PersonRef;
  /** Days overdue / without changes; the count of issues; the limit. */
  days?: number;
  count?: number;
  limit?: number;
  column?: string;
}

/** GET api/dashboard (the same shapes as backend/src/shared/interfaces/dashboard.interface.ts) — the projects the user leads (all of them — a manager of the legal entity). */
export interface DashboardView {
  days: number;
  /** For the filters: every project and person in reach, whatever is chosen. */
  options: { projects: { key: string; name: string; color: string }[]; people: PersonRef[] };
  kpi: DashboardKpi;
  projects: DashboardProject[];
  people: DashboardPerson[];
  weekly: { week: string; done: number }[];
  attention: DashboardAlert[];
}
