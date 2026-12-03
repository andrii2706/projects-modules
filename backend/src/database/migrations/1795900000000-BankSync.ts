import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The payments come from the bank by themselves: twice a working day (9:00 — the day before and the days off,
 * 17:00 — today) the module reads the statement of the account of the seller and pays the invoices it recognises.
 * Every payment read is kept once (a fingerprint); the ones not recognised wait for the main administrator. Also:
 * Enterprise — a request, the term of a payment without an invoice comes from its purpose; how and from which
 * payment an invoice was paid; when it was sent by mail.
 */
export class BankSync1795900000000 implements MigrationInterface {
  name = 'BankSync1795900000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE billing_subscriptions
        ADD COLUMN enterprise_requested_at timestamptz,
        ADD COLUMN enterprise_note varchar(1000) NOT NULL DEFAULT '';
      CREATE TABLE bank_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        fingerprint varchar(64) NOT NULL UNIQUE,
        booked_on date NOT NULL,
        amount numeric(12, 2) NOT NULL,
        payer_name varchar(300) NOT NULL DEFAULT '',
        payer_code varchar(12) NOT NULL DEFAULT '',
        payer_iban varchar(34) NOT NULL DEFAULT '',
        purpose varchar(1000) NOT NULL DEFAULT '',
        doc_number varchar(60) NOT NULL DEFAULT '',
        source varchar(10) NOT NULL,
        status varchar(12) NOT NULL,
        invoice_id uuid,
        legal_entity_id uuid REFERENCES legal_entities(id) ON DELETE SET NULL,
        note varchar(300) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX bank_transactions_status_idx ON bank_transactions (status, booked_on DESC);
      ALTER TABLE billing_invoices
        ADD COLUMN paid_how varchar(10),
        ADD COLUMN bank_transaction_id uuid REFERENCES bank_transactions(id) ON DELETE SET NULL,
        ADD COLUMN sent_at timestamptz;
      ALTER TABLE bank_transactions
        ADD CONSTRAINT bank_transactions_invoice_fk FOREIGN KEY (invoice_id) REFERENCES billing_invoices(id) ON DELETE SET NULL;
      CREATE TABLE bank_sync_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slot varchar(20) NOT NULL UNIQUE,
        from_day date NOT NULL,
        to_day date NOT NULL,
        source varchar(10) NOT NULL,
        started_at timestamptz NOT NULL DEFAULT now(),
        finished_at timestamptz,
        read integer NOT NULL DEFAULT 0,
        added integer NOT NULL DEFAULT 0,
        matched integer NOT NULL DEFAULT 0,
        unmatched integer NOT NULL DEFAULT 0,
        renewed integer NOT NULL DEFAULT 0,
        error varchar(500) NOT NULL DEFAULT ''
      );
      CREATE INDEX bank_sync_runs_started_idx ON bank_sync_runs (started_at DESC);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE bank_sync_runs;
      ALTER TABLE billing_invoices DROP COLUMN sent_at, DROP COLUMN bank_transaction_id, DROP COLUMN paid_how;
      DROP TABLE bank_transactions;
      ALTER TABLE billing_subscriptions DROP COLUMN enterprise_note, DROP COLUMN enterprise_requested_at;
    `);
  }
}
