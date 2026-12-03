import type { ColumnCategory } from '../interfaces/project.interface';

/** The periods of the dashboard, days. */
export const DASHBOARD_PERIODS = [7, 14, 30] as const;
export const DASHBOARD_DEFAULT_DAYS = 14;

/** The shades of the stages: the first column of a meaning — the first shade, the next — the next one. */
export const STAGE_SHADES: Record<ColumnCategory, readonly string[]> = {
  todo: ['#cfcdc4', '#b8b6ac'],
  progress: ['#8a4b1c', '#c08552', '#ddb08a'],
  done: ['#2f7a3b', '#5c9c66'],
};
