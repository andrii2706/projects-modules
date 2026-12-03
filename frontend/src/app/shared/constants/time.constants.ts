/** The story points of the planning poker; «?» — no estimate. */
export const STORY_POINT_OPTIONS = [0, 1, 2, 3, 5, 8, 13, 21] as const;

/** As in Jira: a day of work — 8 hours, a week — 5 days. */
export const DAY_MINUTES = 8 * 60;
export const WEEK_MINUTES = 5 * DAY_MINUTES;

/** The hint under a field of time. */
export const DURATION_HINT = '1т = 5д · 1д = 8г · також «г», «хв»: «2г 30хв»';

/** A deadline closer than this many days is shown in yellow. */
export const DEADLINE_SOON_DAYS = 7;
