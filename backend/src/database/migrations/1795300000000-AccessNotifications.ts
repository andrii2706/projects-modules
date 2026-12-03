import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The access of employees to a project (who sees it, the members and their roles) and the e-mail notifications
 * (who watches an issue, the settings of a person, the queue of letters).
 *
 * Every project — the ones that exist too — is seen only by its members, its lead and the managers of the legal
 * entity. The members of a project that exists are the people who already worked in it: the assignees, the
 * authors of issues and of comments. The events written before are not mailed.
 */
export class AccessNotifications1795300000000 implements MigrationInterface {
  name = 'AccessNotifications1795300000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE project_members (
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        role varchar(10) NOT NULL CHECK (role IN ('member', 'viewer')),
        added_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (project_id, account_id)
      );
      CREATE INDEX project_members_account_idx ON project_members (account_id);
      INSERT INTO project_members (project_id, account_id, role)
        SELECT DISTINCT w.project_id, w.account_id, 'member' FROM (
            SELECT project_id, assignee_id AS account_id FROM issues
            UNION SELECT project_id, reporter_id FROM issues
            UNION SELECT i.project_id, c.author_id FROM issue_comments c JOIN issues i ON i.id = c.issue_id
          ) w
          JOIN projects p ON p.id = w.project_id
          JOIN accounts a ON a.id = w.account_id AND a.legal_entity_id = p.legal_entity_id AND a.is_active
          WHERE a.id IS DISTINCT FROM p.lead_id AND (p.lead_id IS NOT NULL OR a.id IS DISTINCT FROM p.created_by)
        ON CONFLICT DO NOTHING;

      CREATE TABLE issue_watchers (
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        watching boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (issue_id, account_id)
      );
      CREATE INDEX issue_watchers_account_idx ON issue_watchers (account_id);
      INSERT INTO issue_watchers (issue_id, account_id)
        SELECT id, assignee_id FROM issues WHERE assignee_id IS NOT NULL
        UNION SELECT id, reporter_id FROM issues WHERE reporter_id IS NOT NULL
        UNION SELECT issue_id, author_id FROM issue_comments WHERE author_id IS NOT NULL
        ON CONFLICT DO NOTHING;

      CREATE TABLE notification_settings (
        account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        events jsonb NOT NULL,
        cadence varchar(10) NOT NULL DEFAULT 'instant' CHECK (cadence IN ('instant', 'hourly', 'daily')),
        quiet_nights boolean NOT NULL DEFAULT true,
        -- NULL: weekly for the lead of a project, off for everyone else
        digest varchar(10) CHECK (digest IN ('weekly', 'daily', 'off')),
        muted boolean NOT NULL DEFAULT false,
        digest_sent_for date,
        reminders_sent_for date,
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      ALTER TABLE issue_events ADD COLUMN queued_at timestamptz;
      UPDATE issue_events SET queued_at = now();
      CREATE INDEX issue_events_unqueued_idx ON issue_events (at) WHERE queued_at IS NULL;

      CREATE TABLE notification_queue (
        id bigserial PRIMARY KEY,
        account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        issue_id uuid REFERENCES issues(id) ON DELETE CASCADE,
        project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
        kind varchar(16) NOT NULL,
        items jsonb NOT NULL DEFAULT '[]',
        created_at timestamptz NOT NULL DEFAULT now(),
        send_after timestamptz NOT NULL,
        sent_at timestamptz,
        attempts integer NOT NULL DEFAULT 0,
        last_error varchar(300)
      );
      CREATE INDEX notification_queue_due_idx ON notification_queue (send_after) WHERE sent_at IS NULL;
      CREATE INDEX notification_queue_sent_idx ON notification_queue (account_id, sent_at) WHERE sent_at IS NOT NULL;
      CREATE UNIQUE INDEX notification_queue_open_idx ON notification_queue (account_id, issue_id, kind)
        WHERE sent_at IS NULL;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE IF EXISTS notification_queue, notification_settings, issue_watchers, project_members;
      DROP INDEX IF EXISTS issue_events_unqueued_idx;
      ALTER TABLE issue_events DROP COLUMN IF EXISTS queued_at;
    `);
  }
}
