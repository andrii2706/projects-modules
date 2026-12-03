/**
 * The list of labels with one more: trimmed, lower case as the board shows them, no repeats; null — nothing to add
 * (empty, too long, a repeat or the list is full).
 */
export function addLabel(
  list: readonly string[],
  text: string,
  maxLength: number,
  maxCount: number,
): string[] | null {
  const label = text.trim().replace(/,+$/, '').trim().toLowerCase();
  if (!label || label.length > maxLength || list.length >= maxCount || list.includes(label))
    return null;
  return [...list, label];
}

/** The labels of the project not chosen yet that start with (or contain) what is typed; the starting ones first. */
export function labelSuggestions(
  known: readonly string[],
  chosen: readonly string[],
  draft: string,
  limit: number,
): string[] {
  const q = draft.trim().toLowerCase();
  const free = known.filter((l) => !chosen.includes(l));
  if (!q) return free.slice(0, limit);
  const starts = free.filter((l) => l.startsWith(q));
  const contains = free.filter((l) => !l.startsWith(q) && l.includes(q));
  return [...starts, ...contains].slice(0, limit);
}
