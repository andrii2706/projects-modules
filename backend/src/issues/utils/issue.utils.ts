import { ISSUE_REF_PATTERN } from '../../projects/projects.constants.js';

/** «пв-214» → { key: 'ПВ', number: 214 }; null — not a key of an issue. */
export function parseIssueRef(ref: string): { key: string; number: number } | null {
  const m = ISSUE_REF_PATTERN.exec((ref ?? '').trim().toUpperCase());
  return m ? { key: m[1]!, number: Number(m[2]) } : null;
}

export const issueKey = (projectKey: string, number: number) => `${projectKey}-${number}`;

/** Labels as typed: trimmed, lower case, without repeats and empty ones (≤ 10). */
export function normalizeLabels(labels: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const raw of labels ?? []) {
    const l = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (l) seen.add(l);
  }
  return [...seen].slice(0, 10);
}

/** The value of a field in the history: short text, no more than the column holds. */
export function historyValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const text = Array.isArray(value)
    ? value.join(', ')
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value as string | number | boolean);
  return text.length > 300 ? `${text.slice(0, 297)}…` : text;
}

/** Fields whose values the history never keeps (they may hold anything) — only that they changed. */
export const SECRET_FIELDS = new Set(['description']);
