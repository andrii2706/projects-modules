import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The own payment of the module — for a company that works with this module only (registered here itself, or
 * switched on by the main administrator): the plan, the free period, the invoices and when they were paid; the
 * requisites of the seller and the prices — one row. The companies of the portal keep paying through the portal.
 */
export class Billing1795800000000 implements MigrationInterface {
  name = 'Billing1795800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE legal_entities
        ADD COLUMN billing_required boolean NOT NULL DEFAULT false,
        ADD COLUMN billing_since date;
      UPDATE legal_entities SET billing_required = true, billing_since = created_at::date WHERE source = 'self';
      CREATE TABLE billing_settings (
        id integer PRIMARY KEY,
        seller jsonb,
        monthly_price numeric(12, 2),
        yearly_price numeric(12, 2),
        service_name varchar(300) NOT NULL DEFAULT '',
        invoice_prefix varchar(20) NOT NULL DEFAULT '',
        due_days integer NOT NULL DEFAULT 5,
        trial_days integer NOT NULL DEFAULT 14,
        updated_by varchar(200) NOT NULL DEFAULT '',
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE billing_subscriptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        legal_entity_id uuid NOT NULL UNIQUE REFERENCES legal_entities(id) ON DELETE CASCADE,
        plan varchar(20) NOT NULL,
        trial_until date NOT NULL,
        paid_until date,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE billing_invoices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        year integer NOT NULL,
        sequence integer NOT NULL,
        number varchar(40) NOT NULL UNIQUE,
        subscription_id uuid REFERENCES billing_subscriptions(id) ON DELETE SET NULL,
        legal_entity_id uuid REFERENCES legal_entities(id) ON DELETE SET NULL,
        plan varchar(20) NOT NULL,
        period_from date NOT NULL,
        period_to date NOT NULL,
        description varchar(500) NOT NULL,
        net numeric(12, 2) NOT NULL,
        vat_amount numeric(12, 2) NOT NULL,
        total numeric(12, 2) NOT NULL,
        issued_at date NOT NULL,
        due_date date NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'ISSUED',
        paid_at date,
        seller jsonb NOT NULL,
        buyer jsonb NOT NULL,
        created_by varchar(200) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (year, sequence)
      );
      CREATE INDEX billing_invoices_entity_idx ON billing_invoices (legal_entity_id, issued_at DESC);
      CREATE INDEX billing_invoices_open_idx ON billing_invoices (status) WHERE status = 'ISSUED';
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE billing_invoices;
      DROP TABLE billing_subscriptions;
      DROP TABLE billing_settings;
      ALTER TABLE legal_entities DROP COLUMN billing_since, DROP COLUMN billing_required;
    `);
  }
}
