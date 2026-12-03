import type {
  BoardGroup,
  BoardLane,
  BoardColumnCards,
  BoardColumnView,
  IssueCard,
  PersonRef,
  QuickFilter,
} from '../interfaces/project.interface';
import { addDays } from './projects.utils';

/**
 * The board after a card is dropped: taken out of its column and put at `index` of the target (the same
 * answer the API gives — the page shows it at once and asks the API after).
 */
export function moveCard(
  columns: readonly BoardColumnCards[],
  key: string,
  toColumnId: string,
  index: number,
): BoardColumnCards[] {
  const card = columns.flatMap((c) => c.cards).find((c) => c.key === key);
  if (!card) return [...columns];
  return columns.map((column) => {
    const cards = column.cards.filter((c) => c.key !== key);
    if (column.id === toColumnId) {
      cards.splice(Math.max(0, Math.min(index, cards.length)), 0, {
        ...card,
        columnId: toColumnId,
      });
    }
    return { ...column, cards };
  });
}

/** The place of a card among the cards of the target column (without itself) from its current place. */
export function indexWithout(column: BoardColumnCards, key: string, index: number): number {
  const at = column.cards.findIndex((c) => c.key === key);
  return at >= 0 && at < index ? index - 1 : index;
}

/** The cards that pass the quick filters and the chosen people (all filters at once, as in Jira). */
export function cardPasses(
  card: IssueCard,
  filters: ReadonlySet<QuickFilter>,
  people: ReadonlySet<string>,
  me: string | null,
  today: string,
): boolean {
  if (filters.has('mine') && card.assignee?.id !== me) return false;
  if (filters.has('bugs') && card.type !== 'bug') return false;
  if (filters.has('unassigned') && card.assignee) return false;
  if (filters.has('week') && (!card.dueDate || card.dueDate > addDays(today, 7))) return false;
  if (people.size && !(card.assignee && people.has(card.assignee.id))) return false;
  return true;
}

/** Over the WIP limit: more cards than the limit of the column. */
export function overLimit(column: Pick<BoardColumnCards, 'wipLimit' | 'cards'>): boolean {
  return column.wipLimit !== null && column.cards.length > column.wipLimit;
}

/** The people of the cards of the board first (the avatars of the filter), then the rest. */
export function boardPeople(
  columns: readonly BoardColumnCards[],
  all: readonly PersonRef[],
): PersonRef[] {
  const onBoard = new Set(
    columns.flatMap((c) => c.cards.map((card) => card.assignee?.id)).filter(Boolean),
  );
  return [...all.filter((p) => onBoard.has(p.id)), ...all.filter((p) => !onBoard.has(p.id))];
}

/**
 * The place a dropped card takes among the other cards of the column: before `beforeKey`, after `afterKey`
 * (the last card shown — the filters may hide some), or at the end.
 */
export function dropIndex(
  column: Pick<BoardColumnCards, 'cards'>,
  dragKey: string,
  beforeKey: string | null,
  afterKey: string | null,
): number {
  const keys = column.cards.map((c) => c.key).filter((k) => k !== dragKey);
  if (beforeKey && keys.includes(beforeKey)) return keys.indexOf(beforeKey);
  if (afterKey && keys.includes(afterKey)) return keys.indexOf(afterKey) + 1;
  return keys.length;
}

/** The columns of the board after a change of the columns (the answer of the API): the cards stay with their column. */
export function mergeColumns(
  columns: readonly BoardColumnCards[],
  views: readonly BoardColumnView[],
): BoardColumnCards[] {
  const old = new Map(columns.map((c) => [c.id, c]));
  return [...views]
    .sort((a, b) => a.position - b.position)
    .map((v) => ({ ...v, cards: old.get(v.id)?.cards ?? [], hidden: old.get(v.id)?.hidden ?? 0 }));
}

/** The board with a new card in its column (at the top or at the end); a card already there is not doubled. */
export function addCard(
  columns: readonly BoardColumnCards[],
  card: IssueCard,
  top: boolean,
): BoardColumnCards[] {
  if (columns.some((c) => c.cards.some((x) => x.key === card.key))) return [...columns];
  return columns.map((c) =>
    c.id === card.columnId ? { ...c, cards: top ? [card, ...c.cards] : [...c.cards, card] } : c,
  );
}

/**
 * Where a dragged column goes: the index among the columns (without itself) by the pointer over the column
 * `over` — its left half puts it before, the right half after.
 */
export function columnDropIndex(
  ids: readonly string[],
  dragged: string,
  over: string,
  pointerX: number,
  rect: { left: number; width: number },
): number {
  const rest = ids.filter((id) => id !== dragged);
  const at = rest.indexOf(over);
  if (at < 0) return ids.indexOf(dragged);
  return pointerX < rect.left + rect.width / 2 ? at : at + 1;
}

/**
 * The lanes of the board grouped by story (Jira «Subtasks»): every parent with subtasks on the board — in the order
 * of the board — then «Інші задачі» (key '') with the cards that are neither subtasks nor such parents.
 */
export function boardLanes(columns: readonly BoardColumnCards[]): BoardLane[] {
  const cards = columns.flatMap((c) => c.cards.map((card) => ({ card, column: c })));
  const byKey = new Map(cards.map((x) => [x.card.key, x]));
  const lanes: BoardLane[] = [];
  const seen = new Set<string>();
  for (const { card } of cards) {
    if (card.type !== 'subtask' || !card.parentKey || seen.has(card.parentKey)) continue;
    seen.add(card.parentKey);
    const parent = byKey.get(card.parentKey);
    const subtasks = cards.filter(
      (x) => x.card.parentKey === card.parentKey && x.card.type === 'subtask',
    );
    lanes.push({
      key: card.parentKey,
      title: parent?.card.title ?? card.parentKey,
      parent: parent
        ? {
            key: parent.card.key,
            title: parent.card.title,
            type: parent.card.type,
            status: parent.column.name,
            category: parent.column.category,
            assignee: parent.card.assignee?.fullName ?? null,
          }
        : null,
      count: subtasks.length,
      done: subtasks.filter((x) => x.column.category === 'done').length,
    });
  }
  const others = cards.filter((x) => x.card.type !== 'subtask' && !seen.has(x.card.key)).length;
  if (others) lanes.push({ key: '', title: 'Інші задачі', parent: null, count: others, done: 0 });
  return lanes;
}

/** Whether the board has subtasks — then it is grouped by story from the start, as Jira does. */
export function hasSubtasks(columns: readonly BoardColumnCards[]): boolean {
  return columns.some((c) => c.cards.some((card) => card.type === 'subtask' && !!card.parentKey));
}

/** The grouping of the board: the one the user chose (kept per project), otherwise by story when there are subtasks. */
export function boardGroupOf(saved: string | null, subtasks: boolean): BoardGroup {
  if (saved === 'none' || saved === 'stories') return saved;
  return subtasks ? 'stories' : 'none';
}

/** «1/3» on the card of a story (task, bug) with subtasks; an epic counts its issues elsewhere. */
export function subtaskProgress(card: IssueCard): { done: number; total: number } | null {
  if (card.type === 'epic' || card.type === 'subtask' || !card.childCount) return null;
  return { done: card.childDone, total: card.childCount };
}

/** The cards of a lane in one column. */
export function laneCardsOf(
  lanes: readonly BoardLane[],
  key: string,
  cards: readonly IssueCard[],
): IssueCard[] {
  if (key) return cards.filter((c) => c.type === 'subtask' && c.parentKey === key);
  const parents = new Set(lanes.map((l) => l.key));
  return cards.filter(
    (c) =>
      !(c.type === 'subtask' && c.parentKey && parents.has(c.parentKey)) && !parents.has(c.key),
  );
}
