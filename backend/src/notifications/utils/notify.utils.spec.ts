import { describe, expect, it } from 'vitest';
import { esc } from './letters.utils.js';
import { vocabularyOf } from '../../projects/industry.constants.js';
import { atKyiv, eventCategory, issueSubject, kyivDate, mergeChanges, mondayOf, sendAfter } from './notify.utils.js';
import { readUnsubscribe, signUnsubscribe } from './unsubscribe.utils.js';

const at = (iso: string) => new Date(iso);

describe('when a letter goes', () => {
  it('groups the changes of 10 minutes', () => {
    expect(sendAfter(at('2026-11-23T10:00:00Z'), 'instant', true).toISOString()).toBe('2026-11-23T10:10:00.000Z');
  });

  it('at the next full hour, or at 9:00 Kyiv of the next morning', () => {
    expect(sendAfter(at('2026-11-23T10:05:00Z'), 'hourly', false).toISOString()).toBe('2026-11-23T11:00:00.000Z');
    // 12:05 Kyiv (winter, UTC+2) → 9:00 Kyiv tomorrow = 07:00 UTC
    expect(sendAfter(at('2026-11-23T10:05:00Z'), 'daily', true).toISOString()).toBe('2026-11-24T07:00:00.000Z');
  });

  it('not at night when asked: 22:30 Kyiv → 8:00 Kyiv', () => {
    expect(sendAfter(at('2026-11-23T20:30:00Z'), 'instant', true).toISOString()).toBe('2026-11-24T06:00:00.000Z');
    expect(sendAfter(at('2026-11-23T20:30:00Z'), 'instant', false).toISOString()).toBe('2026-11-23T20:40:00.000Z');
  });

  it('Kyiv time in summer and in winter', () => {
    expect(atKyiv(2026, 7, 1, 9).toISOString()).toBe('2026-07-01T06:00:00.000Z');
    expect(atKyiv(2026, 12, 1, 9).toISOString()).toBe('2026-12-01T07:00:00.000Z');
    expect(kyivDate(at('2026-11-23T22:30:00Z'))).toBe('2026-11-24');
    expect(mondayOf(at('2026-11-26T12:00:00Z'))).toBe('2026-11-23');
    expect(mondayOf(at('2026-11-23T05:00:00Z'))).toBe('2026-11-23');
  });
});

describe('what a letter says', () => {
  it('the setting of an event', () => {
    expect(eventCategory('moved', 'status')).toBe('status');
    expect(eventCategory('field', 'assigneeId')).toBe('assigned');
    expect(eventCategory('field', 'priority')).toBe('estimate');
    expect(eventCategory('field', 'labels')).toBe('details');
    expect(eventCategory('unknown', null)).toBeNull();
  });

  it('the letter speaks the words of the company: an audit firm has «Робота» and «Зауваження», no epics', () => {
    const change = (field: string, from: string, to: string) => ({
      kind: 'field' as const,
      field,
      from,
      to,
      actorId: 'a',
      at: '2026-11-23T10:00:00Z',
    });
    const lines = mergeChanges(
      [change('type', 'task', 'bug'), { ...change('parentKey', 'ВК-1', 'ВК-2'), at: '2026-11-23T10:01:00Z' }],
      vocabularyOf('audit'),
    );
    expect(lines.map((l) => [l.label, l.from, l.to])).toEqual([
      ['Тип', 'Задача', 'Зауваження'],
      ['Робота', 'ВК-1', 'ВК-2'],
    ]);
    expect(mergeChanges([change('type', 'task', 'bug')])[0]?.to).toBe('Помилка');
  });

  it('a field changed twice — once, from the first value to the last; back to the start — nothing', () => {
    const lines = mergeChanges([
      {
        kind: 'moved',
        field: 'status',
        from: 'До виконання',
        to: 'У роботі',
        actorId: 'a',
        at: '2026-11-23T10:00:00Z',
      },
      { kind: 'moved', field: 'status', from: 'У роботі', to: 'Готово', actorId: 'a', at: '2026-11-23T10:05:00Z' },
      { kind: 'field', field: 'priority', from: 'low', to: 'high', actorId: 'a', at: '2026-11-23T10:01:00Z' },
      { kind: 'field', field: 'priority', from: 'high', to: 'low', actorId: 'a', at: '2026-11-23T10:02:00Z' },
      { kind: 'comment', field: null, from: null, to: null, actorId: 'b', at: '2026-11-23T10:03:00Z' },
    ]);
    expect(lines.map((l) => [l.label, l.from, l.to])).toEqual([
      ['Статус', 'До виконання', 'Готово'],
      ['Коментар', null, 'новий коментар — текст у задачі'],
    ]);
    expect(issueSubject('ПВ-6', lines)).toBe('ПВ-6: статус «Готово», новий коментар');
  });

  it('the texts of people never become markup', () => {
    expect(esc('<img src=x onerror=alert(1)> & "')).toBe('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;');
  });
});

describe('the links «Відписатися»', () => {
  const key = Buffer.alloc(32, 7);
  const a = '33333333-3333-4333-8333-333333333333';

  it('a signed token comes back; a changed one or one of another key does not', () => {
    const t = signUnsubscribe({ a, k: 'issue', i: a }, key);
    expect(readUnsubscribe(t, key)).toEqual({ a, k: 'issue', i: a });
    expect(readUnsubscribe(t, Buffer.alloc(32, 8))).toBeNull();
    const [body, sig] = t.split('.');
    const other = Buffer.from(JSON.stringify({ a: a.replace('3', '4'), k: 'all' })).toString('base64url');
    expect(readUnsubscribe(`${other}.${sig}`, key)).toBeNull();
    expect(readUnsubscribe(`${body}`, key)).toBeNull();
    expect(readUnsubscribe('', key)).toBeNull();
  });
});
