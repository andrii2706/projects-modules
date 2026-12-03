import { describe, expect, it } from 'vitest';
import {
  alertText,
  daysText,
  deltaText,
  lastActivityText,
  share,
  stageColors,
} from './dashboard.utils';

describe('dashboard utils', () => {
  it('stage colours: the second column of a meaning takes the next shade', () => {
    expect(
      stageColors([
        { category: 'todo' },
        { category: 'progress' },
        { category: 'progress' },
        { category: 'done' },
      ]),
    ).toEqual(['#cfcdc4', '#8a4b1c', '#c08552', '#2f7a3b']);
  });

  it('share of an empty total is 0', () => {
    expect(share(3, 0)).toBe(0);
    expect(share(1, 4)).toBe(25);
  });

  it('texts of the numbers', () => {
    expect(deltaText(26, 22, 14)).toBe('+4 до попередніх 14 днів');
    expect(deltaText(5, 7, 7)).toBe('−2 до попередніх 7 днів');
    expect(deltaText(3, 3, 30)).toBe('як і за попередні 30 днів');
    expect(daysText(null)).toBe('—');
    expect(daysText(2.94)).toBe('2,9 дн');
  });

  it('the last action of a person', () => {
    expect(lastActivityText(null, '2026-11-23')).toBe('ще не було');
    expect(lastActivityText('2026-11-23T08:00:00Z', '2026-11-23')).toBe('сьогодні');
    expect(lastActivityText('2026-11-22T08:00:00Z', '2026-11-23')).toBe('вчора');
    expect(lastActivityText('2026-11-18T08:00:00Z', '2026-11-23')).toBe('5 днів тому');
  });

  it('the lines of «Потребує уваги» lead to the issue or the board', () => {
    expect(alertText({ kind: 'overdue', projectKey: 'ДО', issueKey: 'ДО-37', days: 2 })).toEqual({
      text: 'ДО-37 прострочена на 2 дні',
      link: ['/i', 'ДО-37'],
    });
    expect(
      alertText({ kind: 'wip', projectKey: 'ДО', column: 'У роботі', count: 4, limit: 3 }).text,
    ).toBe('ДО: «У роботі» понад ліміт (4 з 3)');
    expect(alertText({ kind: 'unassigned', projectKey: 'ДО', count: 4 }).link).toEqual([
      '/p',
      'ДО',
    ]);
  });
});
