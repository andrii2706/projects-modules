import type { GanttIssue, GanttProject, WorkloadPerson } from '../interfaces/project.interface';
import {
  dayDiff,
  ganttBar,
  ganttColumns,
  ganttRows,
  hoursText,
  loadCell,
  mondayOfIso,
  shiftDates,
  workDays,
} from './gantt.utils';

const issue = (key: string, parentKey: string | null = null): GanttIssue => ({
  key,
  parentKey,
  type: parentKey ? 'subtask' : 'story',
  title: key,
  assignee: null,
  status: 'До роботи',
  category: 'todo',
  start: '2026-11-02',
  end: '2026-11-06',
  startSet: true,
  endSet: true,
  startTime: null,
  dueTime: null,
  progress: 0,
  storyPoints: null,
  time: { estimate: null, spent: 0, remaining: null },
  overdue: false,
});

const project = (issues: GanttIssue[]): GanttProject => ({
  key: 'ДО',
  name: 'Документообіг',
  color: '#2f6fd6',
  lead: null,
  start: '2026-11-02',
  startTime: null,
  deadlineDate: '2026-12-31',
  deadlineTime: null,
  progress: 10,
  overdue: false,
  canEdit: true,
  issues,
});

describe('gantt.utils', () => {
  it('дні, понеділок, робочі дні', () => {
    expect(dayDiff('2026-11-02', '2026-11-09')).toBe(7);
    expect(mondayOfIso('2026-11-08')).toBe('2026-11-02');
    expect(workDays('2026-11-02', '2026-11-08')).toBe(5);
  });

  it('колонки за масштабами', () => {
    const days = ganttColumns('2026-11-06', '2026-11-08', 'day');
    expect(days.map((c) => [c.label, c.weekend])).toEqual([
      ['6', false],
      ['7', true],
      ['8', true],
    ]);
    const weeks = ganttColumns('2026-11-04', '2026-11-20', 'week');
    expect(weeks.map((c) => [c.start, c.end, c.days])).toEqual([
      ['2026-11-04', '2026-11-08', 5],
      ['2026-11-09', '2026-11-15', 7],
      ['2026-11-16', '2026-11-20', 5],
    ]);
    expect(ganttColumns('2026-11-15', '2027-01-10', 'month').map((c) => c.label)).toEqual([
      'Лис 26',
      'Гру 26',
      'Січ 27',
    ]);
    expect(ganttColumns('2026-11-15', '2027-02-10', 'quarter').map((c) => c.label)).toEqual([
      '4 кв. 2026',
      '1 кв. 2027',
    ]);
  });

  it('смужка: позиція, обрізання, поза періодом', () => {
    expect(ganttBar('2026-11-02', '2026-11-30', '2026-11-04', '2026-11-05', 10)).toEqual({
      left: 20,
      width: 20,
      clippedStart: false,
      clippedEnd: false,
    });
    expect(ganttBar('2026-11-02', '2026-11-30', '2026-10-20', '2026-12-10', 10)).toMatchObject({
      left: 0,
      width: 290,
      clippedStart: true,
      clippedEnd: true,
    });
    expect(ganttBar('2026-11-02', '2026-11-30', '2026-12-01', null, 10)).toBeNull();
    expect(ganttBar('2026-11-02', '2026-11-30', '2026-11-10', null, 10)?.width).toBe(10);
  });

  it('дерево: батько, згортання, сирота вгорі', () => {
    const p = project([issue('ДО-1'), issue('ДО-2', 'ДО-1'), issue('ДО-3', 'ДО-99')]);
    expect(ganttRows([p], new Set()).map((r) => [r.key, r.depth, r.hasChildren])).toEqual([
      ['ДО', 0, true],
      ['ДО-1', 1, true],
      ['ДО-2', 2, false],
      ['ДО-3', 1, false],
    ]);
    expect(ganttRows([p], new Set(['ДО-1'])).map((r) => r.key)).toEqual(['ДО', 'ДО-1', 'ДО-3']);
    expect(ganttRows([p], new Set(['ДО'])).map((r) => r.key)).toEqual(['ДО']);
  });

  it('завантаження людини проти норми', () => {
    const person: WorkloadPerson = {
      id: 'p',
      fullName: 'Оксана П.',
      weekHours: 40,
      days: {
        '2026-11-02': 600,
        '2026-11-03': 600,
        '2026-11-04': 600,
        '2026-11-05': 600,
        '2026-11-06': 600,
      },
      logged: { '2026-11-02': 120 },
    };
    const [week] = ganttColumns('2026-11-02', '2026-11-08', 'week');
    expect(loadCell(person, week!)).toEqual({
      planned: 3000,
      logged: 120,
      norm: 2400,
      level: 'over',
    });
    const [mon] = ganttColumns('2026-11-09', '2026-11-09', 'day');
    expect(loadCell(person, mon!).level).toBe('none');
    expect(
      loadCell(
        { ...person, days: { '2026-11-02': 400 } },
        ganttColumns('2026-11-02', '2026-11-02', 'day')[0]!,
      ).level,
    ).toBe('ok');
    expect(
      loadCell(
        { ...person, days: { '2026-11-02': 60 } },
        ganttColumns('2026-11-02', '2026-11-02', 'day')[0]!,
      ).level,
    ).toBe('low');
    expect(loadCell({ ...person, weekHours: 0 }, week!).level).toBe('over');
  });

  it('години й зсув дат', () => {
    expect(hoursText(450)).toBe('7,5');
    expect(hoursText(2400)).toBe('40');
    expect(shiftDates('2026-11-02', '2026-11-06', 3, 'move')).toEqual({
      startDate: '2026-11-05',
      dueDate: '2026-11-09',
    });
    expect(shiftDates('2026-11-02', '2026-11-06', -10, 'end')).toEqual({
      startDate: '2026-11-02',
      dueDate: '2026-11-02',
    });
    expect(shiftDates('2026-11-02', null, 2, 'end')).toEqual({
      startDate: '2026-11-02',
      dueDate: '2026-11-04',
    });
  });
});
