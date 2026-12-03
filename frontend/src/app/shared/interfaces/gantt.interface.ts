import type { GanttIssue, GanttProject } from './project.interface';

export type GanttScale = 'day' | 'week' | 'month' | 'quarter';

/** A column of the time axis: [start, end] inclusive. */
export interface GanttColumn {
  start: string;
  end: string;
  label: string;
  days: number;
  /** A weekend day (the «Дні» scale only). */
  weekend: boolean;
}

/** A row of the tree: a project or an issue at its depth. */
export type GanttRow =
  | { kind: 'project'; key: string; depth: 0; project: GanttProject; hasChildren: boolean }
  | {
      kind: 'issue';
      key: string;
      depth: number;
      project: GanttProject;
      issue: GanttIssue;
      hasChildren: boolean;
    };

/** Where a bar stands: px from the start of the axis and its width. */
export interface GanttBar {
  left: number;
  width: number;
  /** Cut by the edge of the period. */
  clippedStart: boolean;
  clippedEnd: boolean;
}

/** A cell of the load of a person: planned minutes against the norm of the column. */
export interface LoadCell {
  planned: number;
  logged: number;
  norm: number;
  level: 'none' | 'low' | 'ok' | 'over';
}
