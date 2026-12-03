import { HttpErrorResponse } from '@angular/common/http';
import type { BoardColumnCards, IssueCard } from '../interfaces/project.interface';
import { cardPasses, dropIndex, indexWithout, moveCard, overLimit } from './board.utils';
import {
  apiMessage,
  dueState,
  eventText,
  fieldErrorsOf,
  initials,
  labelColor,
  plural,
  ssoUrl,
  suggestKey,
  uaDate,
} from './projects.utils';

const card = (key: string, over: Partial<IssueCard> = {}): IssueCard => ({
  id: key,
  key,
  number: Number(key.split('-')[1]),
  type: 'task',
  title: key,
  priority: 'medium',
  assignee: null,
  labels: [],
  storyPoints: null,
  dueDate: null,
  dueTime: null,
  cover: null,
  checklist: { done: 0, total: 0 },
  parentKey: null,
  childCount: 0,
  childDone: 0,
  comments: 0,
  epic: null,
  columnId: 'a',
  rank: 0,
  ...over,
});

const column = (id: string, keys: string[], wipLimit: number | null = null): BoardColumnCards => ({
  id,
  name: id,
  category: 'todo',
  position: 0,
  wipLimit,
  hidden: 0,
  cards: keys.map((k) => card(k, { columnId: id })),
});

describe('projects utils', () => {
  it('dates, names, keys', () => {
    expect(uaDate('2026-12-31')).toBe('31.12.2026');
    expect(uaDate(null)).toBe('');
    expect(initials('Олена Вигадана')).toBe('ОВ');
    expect(suggestKey('Портал вступника 3.0')).toBe('ПВ');
    expect(labelColor('клієнт')).toBe(labelColor('клієнт'));
    const forms = ['проєкт', 'проєкти', 'проєктів'] as const;
    expect([1, 3, 5, 11, 21, 22].map((n) => plural(n, forms))).toEqual([
      '1 проєкт',
      '3 проєкти',
      '5 проєктів',
      '11 проєктів',
      '21 проєкт',
      '22 проєкти',
    ]);
  });

  it('the due date of a card', () => {
    expect(dueState('2026-11-19', '2026-11-20')).toBe('late');
    expect(dueState('2026-11-22', '2026-11-20')).toBe('soon');
    expect(dueState('2026-12-01', '2026-11-20')).toBe('');
    expect(dueState('2026-11-19', '2026-11-20', true)).toBe('');
  });

  it('the history in words', () => {
    expect(eventText({ kind: 'moved', field: 'status', to: 'Готово' })).toBe(
      'перемістив у «Готово»',
    );
    expect(eventText({ kind: 'field', field: 'priority', to: 'high' })).toBe(
      'змінив пріоритет на «Високий»',
    );
    expect(eventText({ kind: 'field', field: 'assigneeId', to: null })).toBe('прибрав виконавця');
    expect(eventText({ kind: 'field', field: 'description', to: null })).toBe('змінив опис');
  });

  it('the entrance of the portal never leaves the module', () => {
    expect(ssoUrl('/projects/p/PV')).toBe('/api/portal/sso/projects?next=%2Fprojects%2Fp%2FPV');
    expect(ssoUrl('https://evil.example')).toBe('/api/portal/sso/projects?next=%2Fprojects%2F');
  });

  it('the errors of the API', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        statusCode: 400,
        message: ['x'],
        errors: [{ field: 'key', message: 'Ключ — 2–10' }],
      },
    });
    expect(apiMessage(err)).toBe('Ключ — 2–10');
    expect(fieldErrorsOf(err)).toEqual({ key: 'Ключ — 2–10' });
    expect(apiMessage(new HttpErrorResponse({ status: 0 }))).toMatch(/зв’язку/);
  });
});

describe('board utils', () => {
  it('a card moved to another column and within its own', () => {
    const board = [column('a', ['P-1', 'P-2', 'P-3']), column('b', ['P-4'])];
    const moved = moveCard(board, 'P-2', 'b', 0);
    expect(moved.map((c) => c.cards.map((x) => x.key))).toEqual([
      ['P-1', 'P-3'],
      ['P-2', 'P-4'],
    ]);
    expect(moved[1]!.cards[0]!.columnId).toBe('b');
    // dropped below itself: the place is counted without the card
    expect(indexWithout(board[0]!, 'P-1', 3)).toBe(2);
    const down = moveCard(board, 'P-1', 'a', indexWithout(board[0]!, 'P-1', 3));
    expect(down[0]!.cards.map((x) => x.key)).toEqual(['P-2', 'P-3', 'P-1']);
  });

  it('the place of a drop when filters hide some cards', () => {
    const col = column('a', ['P-1', 'P-2', 'P-3', 'P-4']);
    expect(dropIndex(col, 'P-4', 'P-2', null)).toBe(1);
    expect(dropIndex(col, 'P-1', null, 'P-3')).toBe(2);
    expect(dropIndex(col, 'P-9', null, null)).toBe(4);
  });

  it('quick filters and the WIP limit', () => {
    const me = card('P-1', {
      assignee: { id: 'me', fullName: 'Я' },
      type: 'bug',
      dueDate: '2026-11-22',
    });
    const other = card('P-2', { assignee: { id: 'x', fullName: 'Х' } });
    const today = '2026-11-20';
    expect(cardPasses(me, new Set(['mine', 'bugs', 'week']), new Set(), 'me', today)).toBe(true);
    expect(cardPasses(other, new Set(['mine']), new Set(), 'me', today)).toBe(false);
    expect(cardPasses(other, new Set(), new Set(['x']), 'me', today)).toBe(true);
    expect(cardPasses(card('P-3'), new Set(['unassigned']), new Set(), 'me', today)).toBe(true);
    expect(overLimit(column('a', ['P-1', 'P-2'], 1))).toBe(true);
    expect(overLimit(column('a', ['P-1'], 1))).toBe(false);
  });
});
