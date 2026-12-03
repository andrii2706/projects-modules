import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The schema of «Керування проєктами»: legal entities and accounts from the portal, projects with their board
 * columns, issues with comments, checklists and history, the audit.
 */
export class Init1795200000000 implements MigrationInterface {
  name = 'Init1795200000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE legal_entities (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        edrpou varchar(10) NOT NULL UNIQUE,
        name varchar(300) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE accounts (
        id uuid PRIMARY KEY,
        email varchar(200) NOT NULL,
        full_name varchar(200) NOT NULL,
        role varchar(20) NOT NULL,
        legal_entity_id uuid REFERENCES legal_entities(id) ON DELETE SET NULL,
        is_active boolean NOT NULL DEFAULT true,
        last_seen_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX accounts_entity_idx ON accounts (legal_entity_id);

      CREATE TABLE projects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        legal_entity_id uuid NOT NULL REFERENCES legal_entities(id) ON DELETE CASCADE,
        key varchar(10) NOT NULL,
        name varchar(120) NOT NULL,
        type varchar(10) NOT NULL CHECK (type IN ('scrum', 'kanban', 'list')),
        description text,
        color varchar(7) NOT NULL,
        lead_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        issue_seq integer NOT NULL DEFAULT 0,
        created_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        archived_at timestamptz,
        UNIQUE (legal_entity_id, key)
      );
      CREATE TABLE project_stars (
        account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (account_id, project_id)
      );
      CREATE TABLE board_columns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name varchar(60) NOT NULL,
        category varchar(10) NOT NULL CHECK (category IN ('todo', 'progress', 'done')),
        position integer NOT NULL,
        wip_limit integer CHECK (wip_limit IS NULL OR wip_limit > 0)
      );
      CREATE INDEX board_columns_project_idx ON board_columns (project_id, position);

      CREATE TABLE issues (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        legal_entity_id uuid NOT NULL REFERENCES legal_entities(id) ON DELETE CASCADE,
        number integer NOT NULL,
        type varchar(10) NOT NULL CHECK (type IN ('epic', 'story', 'task', 'bug', 'subtask')),
        title varchar(255) NOT NULL,
        description text,
        column_id uuid NOT NULL REFERENCES board_columns(id) ON DELETE RESTRICT,
        rank double precision NOT NULL,
        priority varchar(8) NOT NULL DEFAULT 'medium'
          CHECK (priority IN ('highest', 'high', 'medium', 'low', 'lowest')),
        assignee_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        reporter_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        parent_id uuid REFERENCES issues(id) ON DELETE SET NULL,
        labels text[] NOT NULL DEFAULT '{}',
        story_points smallint CHECK (story_points IS NULL OR story_points BETWEEN 0 AND 999),
        due_date date,
        cover varchar(7),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        UNIQUE (project_id, number)
      );
      CREATE INDEX issues_column_idx ON issues (column_id, rank);
      CREATE INDEX issues_assignee_idx ON issues (assignee_id) WHERE assignee_id IS NOT NULL;
      CREATE INDEX issues_entity_idx ON issues (legal_entity_id, updated_at DESC);
      CREATE INDEX issues_parent_idx ON issues (parent_id) WHERE parent_id IS NOT NULL;

      CREATE TABLE issue_comments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        author_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        edited_at timestamptz
      );
      CREATE INDEX issue_comments_issue_idx ON issue_comments (issue_id, created_at);
      CREATE TABLE checklist_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        text varchar(300) NOT NULL,
        done boolean NOT NULL DEFAULT false,
        position integer NOT NULL
      );
      CREATE INDEX checklist_items_issue_idx ON checklist_items (issue_id, position);
      CREATE TABLE issue_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        actor_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        kind varchar(20) NOT NULL,
        field varchar(30),
        from_value varchar(300),
        to_value varchar(300),
        at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX issue_events_issue_idx ON issue_events (issue_id, at);
      CREATE INDEX issue_events_at_idx ON issue_events (at DESC);

      CREATE TABLE audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        legal_entity_id uuid,
        account_id uuid,
        action varchar(30) NOT NULL,
        entity varchar(40) NOT NULL,
        entity_id uuid,
        fields text[] NOT NULL DEFAULT '{}',
        ip varchar(64),
        at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_log_entity_at_idx ON audit_log (legal_entity_id, at);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE IF EXISTS audit_log, issue_events, checklist_items, issue_comments, issues, board_columns,
        project_stars, projects, accounts, legal_entities CASCADE;
    `);
  }
}
