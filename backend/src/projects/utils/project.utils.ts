import type { Account } from '../../auth/entities/account.entity.js';
import type { PersonRef } from '../../shared/interfaces/project.interface.js';

export const personOf = (a: Pick<Account, 'id' | 'fullName'> | null | undefined): PersonRef | null =>
  a ? { id: a.id, fullName: a.fullName } : null;

/** «Портал вступника 3.0» → «ПВ»: the first letters of the words, the key a new project is offered. */
export function suggestKey(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-ZА-ЯІЇЄҐ0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => /^[A-ZА-ЯІЇЄҐ]/.test(w));
  const key = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  return key.slice(0, 10);
}
