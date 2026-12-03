import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The own sign-in of the module (sold on its own, without the portal): a password and the code from the phone on
 * the account, the sign-up of a company with a confirmation by email, a new password by a link, an invitation with
 * a link. The id of an account is no longer the id of the portal: the accounts that came from the portal keep it in
 * `portal_user_id` (the same value), so their entrance from the portal goes on as before.
 */
export class OwnAccounts1795600000000 implements MigrationInterface {
  name = 'OwnAccounts1795600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE accounts
        ADD COLUMN portal_user_id uuid,
        ADD COLUMN password_hash varchar(100),
        ADD COLUMN password_changed_at timestamptz,
        ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
        ADD COLUMN failed_count smallint NOT NULL DEFAULT 0,
        ADD COLUMN locked_until timestamptz,
        ADD COLUMN mfa_secret text,
        ADD COLUMN mfa_enabled_at timestamptz,
        ADD COLUMN mfa_last_step bigint,
        ADD COLUMN mfa_failed_count smallint NOT NULL DEFAULT 0,
        ADD COLUMN mfa_recovery text[] NOT NULL DEFAULT '{}',
        ADD COLUMN session_version integer NOT NULL DEFAULT 0;
      UPDATE accounts SET portal_user_id = id;
      CREATE UNIQUE INDEX accounts_portal_user ON accounts (portal_user_id) WHERE portal_user_id IS NOT NULL;
      CREATE UNIQUE INDEX accounts_email_lower ON accounts (lower(email));
      ALTER TABLE legal_entities ADD COLUMN source varchar(10) NOT NULL DEFAULT 'portal';
      ALTER TABLE access_invitations ADD COLUMN token_hash varchar(64);
      CREATE UNIQUE INDEX access_invitations_token ON access_invitations (token_hash) WHERE token_hash IS NOT NULL;
      CREATE TABLE signup_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        token_hash varchar(64) NOT NULL UNIQUE,
        email varchar(200) NOT NULL,
        full_name varchar(200) NOT NULL,
        company_name varchar(300) NOT NULL,
        edrpou varchar(10) NOT NULL,
        password_hash varchar(100) NOT NULL,
        ip varchar(64),
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX signup_requests_email ON signup_requests (lower(email));
      CREATE TABLE password_resets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        token_hash varchar(64) NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE password_resets;
      DROP TABLE signup_requests;
      DROP INDEX access_invitations_token;
      ALTER TABLE access_invitations DROP COLUMN token_hash;
      ALTER TABLE legal_entities DROP COLUMN source;
      DROP INDEX accounts_email_lower;
      DROP INDEX accounts_portal_user;
      ALTER TABLE accounts
        DROP COLUMN portal_user_id, DROP COLUMN password_hash, DROP COLUMN password_changed_at,
        DROP COLUMN must_change_password, DROP COLUMN failed_count, DROP COLUMN locked_until,
        DROP COLUMN mfa_secret, DROP COLUMN mfa_enabled_at, DROP COLUMN mfa_last_step,
        DROP COLUMN mfa_failed_count, DROP COLUMN mfa_recovery, DROP COLUMN session_version;
    `);
  }
}
