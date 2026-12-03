import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The module decides who is in it: invitations by the heads of the company (the portal no longer creates accounts
 * here); the used tickets of the portal in the database (every server of the module sees them); a note of the
 * journal (the reason of a support access). The accounts already here stay as they are.
 */
export class ModuleAccess1795500000000 implements MigrationInterface {
  name = 'ModuleAccess1795500000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE access_invitations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(200) NOT NULL,
        role varchar(20) NOT NULL,
        legal_entity_id uuid REFERENCES legal_entities(id) ON DELETE CASCADE,
        invited_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        expires_at timestamptz NOT NULL,
        accepted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX access_invitations_email ON access_invitations (lower(email)) WHERE accepted_at IS NULL;
      CREATE TABLE used_sso_tickets (
        jti varchar(64) PRIMARY KEY,
        expires_at timestamptz NOT NULL
      );
      ALTER TABLE audit_log ADD COLUMN note varchar(300);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      'ALTER TABLE audit_log DROP COLUMN note; DROP TABLE used_sso_tickets; DROP TABLE access_invitations;',
    );
  }
}
