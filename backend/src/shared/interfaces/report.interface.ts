/** A line of the table of issues of a person in the PDF report. */
export interface PersonReportIssue {
  key: string;
  title: string;
  project: string;
  status: string;
  storyPoints: number | null;
  /** Minutes. */
  estimate: number | null;
  spent: number;
  /** «28.11.2026, 18:00» or «» */
  due: string;
  overdue: boolean;
}

/** One page of the PDF «дашборд працівника». */
export interface PersonReport {
  fullName: string;
  projects: string[];
  closed: number;
  closedPoints: number;
  inProgress: number;
  inProgressPoints: number;
  overdue: number;
  overdueKeys: string[];
  /** Minutes logged in the period and the norm of the period. */
  logged: number;
  norm: number;
  /** Logged / estimated of the issues finished in the period, %; null — none was estimated. */
  accuracy: number | null;
  weeks: { label: string; minutes: number; norm: number }[];
  issues: PersonReportIssue[];
  byProject: { name: string; color: string; minutes: number }[];
}

export interface PersonReportMeta {
  company: string;
  /** «2.11 – 29.11.2026» */
  period: string;
  /** «24.11.2026, 23:10» */
  generatedAt: string;
  /** Story points are shown (an IT company); otherwise no SP anywhere in the report. */
  points?: boolean;
}

/** GET api/reports/people — whom the person may make the report about. */
export interface ReportPerson {
  id: string;
  fullName: string;
}
