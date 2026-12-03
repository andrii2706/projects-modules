import type { BoardColumnCards, IssueCard } from '../interfaces/project.interface';
import { boardGroupOf, boardLanes, hasSubtasks, laneCardsOf, subtaskProgress } from './board.utils';

const card = (
  key: string,
  type: IssueCard['type'],
  parentKey: string | null = null,
): IssueCard => ({
  id: key,
  key,
  number: 1,
  type,
  title: `Задача ${key}`,
  priority: 'medium',
  assignee: null,
  labels: [],
  storyPoints: null,
  dueDate: null,
  dueTime: null,
  cover: null,
  checklist: { done: 0, total: 0 },
  parentKey,
  childCount: 0,
  childDone: 0,
  comments: 0,
  epic: null,
  columnId: 'c1',
  rank: 1,
});

const column = (id: string, name: string, cards: IssueCard[]) =>
  ({
    id,
    name,
    category: id === 'c1' ? 'todo' : id === 'c3' ? 'done' : 'progress',
    wipLimit: null,
    cards,
    hidden: 0,
  }) as unknown as BoardColumnCards;

describe('board lanes', () => {
  const columns = [
    column('c1', 'До роботи', [
      card('ДО-1', 'story'),
      card('ДО-2', 'subtask', 'ДО-1'),
      card('ДО-5', 'task'),
    ]),
    column('c2', 'В роботі', [card('ДО-3', 'subtask', 'ДО-1'), card('ДО-4', 'subtask', 'ДО-9')]),
  ];

  it('доріжки за історіями й «Інші задачі»', () => {
    const lanes = boardLanes(columns);
    expect(lanes.map((l) => [l.key, l.count, l.parent?.status ?? null])).toEqual([
      ['ДО-1', 2, 'До роботи'],
      ['ДО-9', 1, null],
      ['', 1, null],
    ]);
    expect(lanes[1]!.title).toBe('ДО-9');
  });

  it('картки доріжки в колонці', () => {
    const lanes = boardLanes(columns);
    expect(laneCardsOf(lanes, 'ДО-1', columns[1]!.cards).map((c) => c.key)).toEqual(['ДО-3']);
    expect(laneCardsOf(lanes, '', columns[0]!.cards).map((c) => c.key)).toEqual(['ДО-5']);
  });

  it('без підзадач — лише «Інші задачі»', () => {
    expect(boardLanes([column('c1', 'До роботи', [card('ДО-5', 'task')])])).toEqual([
      { key: '', title: 'Інші задачі', parent: null, count: 1, done: 0 },
    ]);
    expect(boardLanes([])).toEqual([]);
  });

  it('доріжка рахує виконані підзадачі', () => {
    const lanes = boardLanes([
      ...columns,
      column('c3', 'Готово', [card('ДО-6', 'subtask', 'ДО-1')]),
    ]);
    expect(lanes[0]).toMatchObject({ key: 'ДО-1', count: 3, done: 1 });
    expect(lanes.at(-1)).toMatchObject({ key: '', done: 0 });
  });

  it('групування за історіями — типово, коли на дошці є підзадачі (як у Jira)', () => {
    expect(hasSubtasks(columns)).toBe(true);
    expect(hasSubtasks([column('c1', 'До роботи', [card('ДО-5', 'task')])])).toBe(false);
    expect(boardGroupOf(null, true)).toBe('stories');
    expect(boardGroupOf(null, false)).toBe('none');
    expect(boardGroupOf('none', true)).toBe('none');
    expect(boardGroupOf('stories', false)).toBe('stories');
    expect(boardGroupOf('щось', true)).toBe('stories');
  });

  it('прогрес підзадач на картці історії, задачі, помилки', () => {
    const story = { ...card('ДО-1', 'story'), childCount: 3, childDone: 1 };
    expect(subtaskProgress(story)).toEqual({ done: 1, total: 3 });
    expect(subtaskProgress(card('ДО-5', 'task'))).toBeNull();
    expect(subtaskProgress({ ...card('ЕП-1', 'epic'), childCount: 4 })).toBeNull();
  });
});
