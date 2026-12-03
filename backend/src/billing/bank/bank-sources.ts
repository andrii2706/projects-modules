import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppEnv } from '../../shared/interfaces/config.interface.js';
import type { BankStatementSource, StatementRow } from '../../shared/interfaces/billing.interface.js';
import { parseStatement } from '../utils/statement.utils.js';

/**
 * Locally only: the statement files (1C / CSV, as the bank exports them) in BANK_DIR stand in for the API of the
 * bank — the scheduled reading, the matching and the page «Оплати модуля» are tried without a bank.
 */
class DirectorySource implements BankStatementSource {
  readonly name = 'Файли виписки (локально)';

  constructor(private readonly dir: string) {}

  async fetch(fromDay: string, toDay: string): Promise<StatementRow[]> {
    const dir = resolve(this.dir);
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch {
      return [];
    }
    const rows: StatementRow[] = [];
    for (const name of names.filter((n) => /\.(txt|csv)$/i.test(n))) {
      rows.push(...parseStatement(await readFile(join(dir, name))).rows);
    }
    return rows.filter((r) => r.bookedOn >= fromDay && r.bookedOn <= toDay);
  }
}

/**
 * The bank of the seller by BANK_PROVIDER — its keys only from the environment (Secret Manager), never the database.
 * null — no bank connected: the administrator uploads the statement file on «Оплати модуля».
 */
export function bankSourceOf(
  env: Pick<AppEnv, 'bankProvider' | 'bankDir' | 'isProduction'>,
): BankStatementSource | null {
  switch (env.bankProvider) {
    case 'dir':
      return env.isProduction ? null : new DirectorySource(env.bankDir);
    default:
      return null;
  }
}
