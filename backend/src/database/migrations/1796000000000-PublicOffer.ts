import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The public offer: a company starts working once its head signs the statement of acceptance with his qualified
 * e-signature (KEP). The company keeps the edition it accepted and the head as the statement names him; every
 * statement offered for signing is kept with its exact text, the signed one — with the signature (CMS, .p7s) itself.
 */
export class PublicOffer1796000000000 implements MigrationInterface {
  name = 'PublicOffer1796000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE legal_entities
        ADD COLUMN offer_version varchar(20),
        ADD COLUMN offer_signed_at timestamptz,
        ADD COLUMN head_name varchar(200) NOT NULL DEFAULT '',
        ADD COLUMN head_position varchar(100) NOT NULL DEFAULT '',
        ADD COLUMN address varchar(300) NOT NULL DEFAULT '';
      CREATE TABLE offer_signatures (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        legal_entity_id uuid NOT NULL REFERENCES legal_entities(id) ON DELETE CASCADE,
        terms_version varchar(20) NOT NULL,
        document text NOT NULL,
        document_sha256 varchar(64) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SIGNED')),
        signer_name varchar(300) NOT NULL DEFAULT '',
        signer_drfo_masked varchar(20) NOT NULL DEFAULT '',
        signer_issuer varchar(500) NOT NULL DEFAULT '',
        kep_level varchar(10),
        signature bytea,
        requested_by uuid,
        signed_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        signed_at timestamptz
      );
      CREATE INDEX offer_signatures_entity_idx ON offer_signatures (legal_entity_id, terms_version);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE offer_signatures;
      ALTER TABLE legal_entities
        DROP COLUMN address,
        DROP COLUMN head_position,
        DROP COLUMN head_name,
        DROP COLUMN offer_signed_at,
        DROP COLUMN offer_version;
    `);
  }
}
