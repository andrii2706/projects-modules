import type { MigrationInterface, QueryRunner } from 'typeorm';

/** How a company works with projects (the words and the templates of the module); null — not chosen yet. */
export class Industry1795700000000 implements MigrationInterface {
  name = 'Industry1795700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE legal_entities ADD COLUMN industry varchar(10)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE legal_entities DROP COLUMN industry`);
  }
}
