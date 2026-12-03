/** The step between neighbouring cards when a column is renumbered. */
export const RANK_STEP = 1024;
/** Closer than this, two ranks are renumbered (a double has ~52 bits: about 40 halvings of one step). */
export const RANK_EPSILON = 1e-6;

/**
 * The rank of a card put between two neighbours (null — the edge of the column).
 * The ranks of the other cards stay as they are.
 */
export function rankBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return RANK_STEP;
  if (before === null) return after! - RANK_STEP;
  if (after === null) return before + RANK_STEP;
  return (before + after) / 2;
}

/** The rank a card takes at `index` among `ranks` (sorted, without the card itself). */
export function rankAt(ranks: readonly number[], index: number): number {
  const i = Math.max(0, Math.min(index, ranks.length));
  return rankBetween(i > 0 ? ranks[i - 1]! : null, i < ranks.length ? ranks[i]! : null);
}

/** The new rank is too close to a neighbour — the column is renumbered first. */
export function needsRenumber(ranks: readonly number[], index: number): boolean {
  const i = Math.max(0, Math.min(index, ranks.length));
  const before = i > 0 ? ranks[i - 1]! : null;
  const after = i < ranks.length ? ranks[i]! : null;
  return before !== null && after !== null && after - before < RANK_EPSILON * 2;
}
