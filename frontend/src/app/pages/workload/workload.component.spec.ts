import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { WorkloadView } from '../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { captureSaves, stubDialogs } from '../../testing/files.testing';
import { WorkloadComponent } from './workload.component';

const view = (): WorkloadView => ({
  from: '2026-11-02',
  to: '2026-11-29',
  today: '2026-11-10',
  canEditNorms: true,
  projects: [
    {
      key: 'ДО',
      name: 'Документообіг',
      color: '#2f6fd6',
      lead: { id: 'me', fullName: 'Оксана Петренко' },
      start: '2026-11-02',
      startTime: null,
      deadlineDate: '2026-11-27',
      deadlineTime: '18:00',
      progress: 40,
      overdue: false,
      canEdit: true,
      issues: [
        {
          key: 'ДО-1',
          parentKey: null,
          type: 'story',
          title: 'Маршрут погодження',
          assignee: { id: 'me', fullName: 'Оксана Петренко' },
          status: 'В роботі',
          category: 'progress',
          start: '2026-11-03',
          end: '2026-11-06',
          startSet: true,
          endSet: true,
          startTime: null,
          dueTime: null,
          progress: 50,
          storyPoints: 5,
          time: { estimate: 600, spent: 300, remaining: 300 },
          overdue: false,
        },
        {
          key: 'ДО-2',
          parentKey: 'ДО-1',
          type: 'subtask',
          title: 'Паралельні кроки',
          assignee: null,
          status: 'До роботи',
          category: 'todo',
          start: '2026-11-04',
          end: '2026-11-05',
          startSet: false,
          endSet: true,
          startTime: null,
          dueTime: null,
          progress: 0,
          storyPoints: null,
          time: { estimate: null, spent: 0, remaining: null },
          overdue: true,
        },
        {
          key: 'ДО-3',
          parentKey: null,
          type: 'task',
          title: 'Без термінів',
          assignee: null,
          status: 'До роботи',
          category: 'todo',
          start: '2026-11-04',
          end: null,
          startSet: false,
          endSet: false,
          startTime: null,
          dueTime: null,
          progress: 0,
          storyPoints: null,
          time: { estimate: null, spent: 0, remaining: null },
          overdue: false,
        },
      ],
    },
  ],
  people: [
    {
      id: 'me',
      fullName: 'Оксана Петренко',
      weekHours: 40,
      days: { '2026-11-03': 600, '2026-11-04': 600, '2026-11-05': 600, '2026-11-06': 600 },
      logged: {},
    },
  ],
});

describe('WorkloadComponent', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeAll(stubDialogs);

  async function setup() {
    try {
      localStorage.removeItem('mr.projects.gantt.scale');
    } catch {
      // no storage
    }
    api = {
      workload: vi.fn(async () => view()),
      updateIssue: vi.fn(async () => ({})),
      setWeekHours: vi.fn(async () => ({ id: 'me', weekHours: 32 })),
      file: vi.fn(async () => ({ blob: new Blob(['x']), disposition: null })),
      workloadExportUrl: vi.fn(() => 'api/workload/export'),
      reportPeople: vi.fn(async () => []),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ProjectsApiService, useValue: api },
        { provide: WorkspaceService, useValue: { projects: signal([]) } },
        {
          provide: SessionService,
          useValue: {
            user: signal({ id: 'me', role: 'ENTITY_ADMIN', fullName: 'Оксана Петренко' }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(WorkloadComponent);
    await fixture.whenStable();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  afterEach(() => vi.restoreAllMocks());

  it('дерево Jira, смужки, дедлайн і «Без дат»', async () => {
    const { el } = await setup();
    const rows = [...el.querySelectorAll('[role=treeitem]')];
    expect(rows.map((r) => r.getAttribute('aria-level'))).toEqual(['1', '2', '3']);
    expect(rows[1]!.textContent).toContain('ДО-1');
    const bars = [...el.querySelectorAll('[role=button][aria-label]')];
    expect(bars).toHaveLength(2);
    expect(bars[1]!.classList).toContain('gantt-overdue');
    expect(bars[1]!.getAttribute('aria-label')).toContain('прострочено');
    expect(el.textContent).toContain('◆');
    expect(el.textContent).toContain('Без дат · 1');
    expect(api['workload']).toHaveBeenCalledWith(expect.objectContaining({ projects: undefined }));
  });

  it('згортання історії ховає підзадачу', async () => {
    const { el, fixture } = await setup();
    el.querySelector<HTMLButtonElement>('[aria-label="Згорнути ДО-1"]')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('[role=treeitem]')).toHaveLength(2);
  });

  it('стрілка зсуває задачу на день, Shift — лише термін; Enter відкриває', async () => {
    const { el, fixture } = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const bar = el.querySelector<HTMLElement>('[role=button][aria-label^="ДО-1"]')!;
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();
    expect(api['updateIssue']).toHaveBeenCalledWith('ДО-1', {
      startDate: '2026-11-04',
      dueDate: '2026-11-07',
    });
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true }));
    await fixture.whenStable();
    expect(api['updateIssue']).toHaveBeenLastCalledWith('ДО-1', {
      startDate: '2026-11-03',
      dueDate: '2026-11-05',
    });
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(navigate).toHaveBeenCalledWith(['/i', 'ДО-1']);
  });

  it('перетягування смужки змінює дати', async () => {
    const { el, fixture } = await setup();
    const bar = el.querySelector<HTMLElement>('[role=button][aria-label^="ДО-1"]')!;
    bar.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, button: 0, bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 124 }));
    document.dispatchEvent(new PointerEvent('pointerup'));
    await fixture.whenStable();
    expect(api['updateIssue']).toHaveBeenCalledWith('ДО-1', {
      startDate: '2026-11-05',
      dueDate: '2026-11-08',
    });
  });

  it('масштаб «Дні», навантаження й норма', async () => {
    const { el, fixture } = await setup();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Дні')!.click();
    await fixture.whenStable();
    expect(api['workload']).toHaveBeenCalledTimes(2);
    const over = el.querySelector('.load-over');
    expect(over?.textContent?.trim()).toBe('10/8');
    const norm = el.querySelector<HTMLInputElement>('input[type=number]')!;
    norm.value = '32';
    norm.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(api['setWeekHours']).toHaveBeenCalledWith('me', 32);
  });

  it('.xlsx і PDF по людині', async () => {
    const saves = captureSaves();
    const { el, fixture } = await setup();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('.xlsx'))!.click();
    await fixture.whenStable();
    expect(saves).toEqual(['Завантаження.xlsx']);
    el.querySelector<HTMLButtonElement>('[aria-label="PDF-дашборд: Оксана Петренко"]')!.click();
    await fixture.whenStable();
    expect(document.body.textContent).toContain('PDF: дашборд працівників');
  });
});
