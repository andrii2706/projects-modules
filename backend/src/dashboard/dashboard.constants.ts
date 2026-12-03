/** The periods the dashboard counts the finished issues for, days. */
export const DASHBOARD_PERIODS = [7, 14, 30] as const;
export const DASHBOARD_DEFAULT_DAYS = 14;
/** How many weeks the chart «Завершено за тижнями» shows. */
export const DASHBOARD_WEEKS = 6;
/** An issue «У роботі» without changes for so many days needs attention. */
export const DASHBOARD_STALE_DAYS = 7;
/** At most so many lines of «Потребує уваги». */
export const DASHBOARD_ALERTS_MAX = 8;
/** The time zone of the days and weeks (the dates of the board are Kyiv dates). */
export const DASHBOARD_TZ = 'Europe/Kyiv';
