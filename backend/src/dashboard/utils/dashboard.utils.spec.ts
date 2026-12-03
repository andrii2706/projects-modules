import { describe, expect, it } from 'vitest';
import { buildAlerts, buildPeople, buildProjects, median, weekSeries } from './dashboard.utils.js';

const projects = [
  { id: 'p1', key: 'ДО', name: 'Документообіг', color: '#8a4b1c', type: 'kanban' as const, lead_id: 'u1' },
];
const columns = [
  { id: 'c1', project_id: 'p1', name: 'До виконання', category: 'todo' as const, wip_limit: null },
  { id: 'c2', project_id: 'p1', name: 'У роботі', category: 'progress' as const, wip_limit: 2 },
  { id: 'c3', project_id: 'p1', name: 'Готово', category: 'done' as const, wip_limit: null },
];
const counts = [
  { column_id: 'c1', assignee_id: 'u1', count: 2, overdue: 1 },
  { column_id: 'c1', assignee_id: null, count: 3, overdue: 0 },
  { column_id: 'c2', assignee_id: 'u2', count: 2, overdue: 0 },
  { column_id: 'c3', assignee_id: 'u1', count: 5, overdue: 0 },
  { column_id: 'c1', assignee_id: 'u3', count: 4, overdue: 0 },
];
const names = new Map([
  ['u1', 'Олена Прикладна'],
  ['u2', 'Олег Навчальний'],
  ['u3', 'Марко Умовний'],
]);

describe('dashboard utils', () => {
  const dash = buildProjects(projects, columns, counts, names);

  it('a project: the stages in the order of the board, the totals, the lead', () => {
    expect(dash[0]!.stages.map((s) => s.count)).toEqual([9, 2, 5]);
    expect(dash[0]).toMatchObject({ total: 16, done: 5, overdue: 1, lead: { id: 'u1', fullName: 'Олена Прикладна' } });
  });

  it('people: counts by stage per project, nobody’s issues are not a person', () => {
    const people = buildPeople(dash, counts, new Map([['u1', 3]]), new Map(), names);
    expect(people.map((p) => p.fullName)).toEqual(['Марко Умовний', 'Олег Навчальний', 'Олена Прикладна']);
    const olena = people.find((p) => p.id === 'u1')!;
    expect(olena.byProject['ДО']).toEqual([2, 0, 5]);
    expect(olena).toMatchObject({ done: 3, overdue: 1, lastActivityAt: null });
  });

  it('attention: overdue first, then a column at its limit, an idle person, issues without an assignee', () => {
    const people = buildPeople(dash, counts, new Map(), new Map(), names);
    const alerts = buildAlerts(
      dash,
      people,
      [{ key: 'ДО-4', number: 4, type: 'bug', assignee_id: 'u1', days: 2 }],
      [],
      new Map([['ДО', 3]]),
      names,
      10,
    );
    expect(alerts.map((a) => a.kind)).toEqual(['overdue', 'wip', 'idle', 'idle', 'unassigned']);
    expect(alerts[1]).toMatchObject({ column: 'У роботі', count: 2, limit: 2 });
    expect(buildAlerts(dash, people, [], [], new Map(), names, 1)).toHaveLength(1);
  });

  it('median and the weeks of the chart', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    const weeks = weekSeries('2026-11-25', 3, new Map([['2026-11-16', 7]]));
    expect(weeks).toEqual([
      { week: '2026-11-09', done: 0 },
      { week: '2026-11-16', done: 7 },
      { week: '2026-11-23', done: 0 },
    ]);
  });
});
