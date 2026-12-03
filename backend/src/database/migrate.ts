/**
 * The migrations as a separate process — a Cloud Run Job before a new version of the API gets the traffic
 * (the API itself runs with DB_MIGRATIONS_RUN=false in production):
 *   node dist/database/migrate.js
 */
import 'reflect-metadata';
import { loadEnv } from '../config/env.js';
import { AppLogger, loggingOptions } from '../platform/logging/index.js';
import dataSource from './data-source.js';

const logger = new AppLogger(loggingOptions('projects-migrate'));

async function main() {
  loadEnv(); // the whole configuration is checked first, the keys included
  await dataSource.initialize();
  const applied = await dataSource.runMigrations({ transaction: 'each' });
  logger.log(
    applied.length ? `Migrations applied: ${applied.map((m) => m.name).join(', ')}` : 'No new migrations',
    'Migrations',
  );
  await dataSource.destroy();
}

main().catch((err: unknown) => {
  logger.fatal('Migrations failed', err instanceof Error ? err : new Error(String(err)), 'Migrations');
  process.exit(1);
});
