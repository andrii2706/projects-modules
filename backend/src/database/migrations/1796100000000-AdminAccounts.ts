import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The main administrator manages every account of the module (as in «Військовий облік»): he creates one with a
 * temporary password that works for a limited time and is changed at the first sign-in. His pages read the journal
 * of the whole module (the latest entries, the last sign-in of each account).
 */
export class AdminAccounts1796100000000 implements MigrationInterface {
  name = 'AdminAccounts1796100000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE accounts ADD COLUMN temporary_password_expires_at timestamptz;
      CREATE INDEX audit_log_at_idx ON audit_log (at DESC);
      CREATE INDEX audit_log_account_action_idx ON audit_log (account_id, action, at DESC);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP INDEX IF EXISTS audit_log_account_action_idx;
      DROP INDEX IF EXISTS audit_log_at_idx;
      ALTER TABLE accounts DROP COLUMN IF EXISTS temporary_password_expires_at;
    `);
  }
}
