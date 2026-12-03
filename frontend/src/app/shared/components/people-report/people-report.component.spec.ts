import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ProjectsApiService } from '../../services/projects-api.service';
import { WorkspaceService } from '../../services/workspace.service';
import { captureSaves, stubDialogs } from '../../../testing/files.testing';
import { PeopleReportComponent } from './people-report.component';

describe('PeopleReportComponent', () => {
  const api = {
    reportPeople: vi.fn(async () => [
      { id: 'a', fullName: 'Оксана Петренко' },
      { id: 'b', fullName: 'Олег Науменко' },
    ]),
    peopleReport: vi.fn(async () => ({
      blob: new Blob(['%PDF']),
      disposition: `attachment; filename*=UTF-8''report.pdf`,
    })),
  };

  beforeAll(stubDialogs);

  async function setup(preset: string[] = []) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectsApiService, useValue: api },
        { provide: WorkspaceService, useValue: { projects: signal([]) } },
      ],
    });
    const fixture = TestBed.createComponent(PeopleReportComponent);
    fixture.componentRef.setInput('preset', preset);
    await fixture.whenStable();
    await fixture.whenStable();
    return { fixture, el: document.body };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    api.peopleReport.mockClear();
  });

  it('усі люди обрані, PDF завантажується з іменем із відповіді', async () => {
    const saves = captureSaves();
    const { fixture, el } = await setup();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    const boxes = [...el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes.map((b) => b.checked)).toEqual([true, true, true]);
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Завантажити PDF'))!
      .click();
    await fixture.whenStable();
    expect(api.peopleReport).toHaveBeenCalledWith(
      expect.objectContaining({ people: ['a', 'b'], projects: undefined }),
    );
    expect(saves).toEqual(['report.pdf']);
    expect(closed).toHaveBeenCalled();
  });

  it('лише обрана людина; без людей кнопка вимкнена', async () => {
    const { fixture, el } = await setup(['b']);
    const boxes = [...el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes.map((b) => b.checked)).toEqual([false, false, true]);
    boxes[2]!.click();
    await fixture.whenStable();
    const button = [...el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Завантажити PDF'),
    )!;
    expect(button.disabled).toBe(true);
    boxes[0]!.click();
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
  });

  it('швидкий період — минулий місяць', async () => {
    const { fixture, el } = await setup();
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.trim() === 'Минулий місяць')!
      .click();
    await fixture.whenStable();
    captureSaves();
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Завантажити PDF'))!
      .click();
    await fixture.whenStable();
    const form = (
      api.peopleReport.mock.calls as unknown as [{ from: string; to: string }][]
    )[0]![0];
    expect(form.from.endsWith('-01')).toBe(true);
    expect(form.to < new Date().toISOString().slice(0, 10)).toBe(true);
  });
});
