import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Estimates in story points (Fibonacci only) and in hours, the work log of an issue, the start and the hour of the due
 * date, the start and the deadline (with the hour) of a project with its reminders, the weekly norm of a person.
 *
 * The story points written before are rounded up to the nearest Fibonacci number (0, 1, 2, 3, 5, 8, 13, 21);
 * more than 21 — 21. The dates and the hours are Kyiv wall time.
 */
export class TimeTracking1795400000000 implements MigrationInterface {
  name = 'TimeTracking1795400000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_story_points_check;
      UPDATE issues SET story_points = CASE
          WHEN story_points <= 0 THEN 0 WHEN story_points <= 1 THEN 1 WHEN story_points <= 2 THEN 2
          WHEN story_points <= 3 THEN 3 WHEN story_points <= 5 THEN 5 WHEN story_points <= 8 THEN 8
          WHEN story_points <= 13 THEN 13 ELSE 21 END
        WHERE story_points IS NOT NULL;
      ALTER TABLE issues
        ADD CONSTRAINT issues_story_points_fibonacci CHECK (story_points IS NULL OR story_points IN (0, 1, 2, 3, 5, 8, 13, 21)),
        ADD COLUMN estimate_minutes integer CHECK (estimate_minutes IS NULL OR estimate_minutes BETWEEN 0 AND 480000),
        ADD COLUMN remaining_minutes integer CHECK (remaining_minutes IS NULL OR remaining_minutes BETWEEN 0 AND 480000),
        ADD COLUMN start_date date,
        ADD COLUMN start_time varchar(5) CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
        ADD COLUMN due_time varchar(5) CHECK (due_time IS NULL OR due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
      CREATE INDEX issues_assignee_due_idx ON issues (assignee_id, due_date) WHERE resolved_at IS NULL;

      CREATE TABLE issue_worklogs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        author_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        started_at timestamptz NOT NULL,
        minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 14400),
        comment text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX issue_worklogs_issue_idx ON issue_worklogs (issue_id, started_at DESC);
      CREATE INDEX issue_worklogs_author_idx ON issue_worklogs (author_id, started_at);

      ALTER TABLE projects
        ADD COLUMN start_date date,
        ADD COLUMN start_time varchar(5) CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
        ADD COLUMN deadline_date date,
        ADD COLUMN deadline_time varchar(5) CHECK (deadline_time IS NULL OR deadline_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
        ADD COLUMN remind_days smallint[] NOT NULL DEFAULT '{7,1}',
        ADD COLUMN deadline_reminded_on date;

      ALTER TABLE accounts ADD COLUMN week_hours smallint NOT NULL DEFAULT 40 CHECK (week_hours BETWEEN 1 AND 80);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE accounts DROP COLUMN week_hours;
      ALTER TABLE projects DROP COLUMN start_date, DROP COLUMN start_time, DROP COLUMN deadline_date,
        DROP COLUMN deadline_time, DROP COLUMN remind_days, DROP COLUMN deadline_reminded_on;
      DROP TABLE issue_worklogs;
      DROP INDEX issues_assignee_due_idx;
      ALTER TABLE issues DROP CONSTRAINT issues_story_points_fibonacci, DROP COLUMN estimate_minutes,
        DROP COLUMN remaining_minutes, DROP COLUMN start_date, DROP COLUMN start_time, DROP COLUMN due_time;
      ALTER TABLE issues ADD CONSTRAINT issues_story_points_check
        CHECK (story_points IS NULL OR story_points BETWEEN 0 AND 999);
    `);
  }
}
