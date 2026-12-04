import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  delayedBusy,
  UiAvatarComponent,
  UiButtonComponent,
  UiDateInputComponent,
  UiIconButtonComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { PeopleReportComponent } from '../../shared/components/people-report/people-report.component';
import { TypeIconComponent } from '../../shared/components/type-icon/type-icon.component';
import {
  GANTT_MONTH_NAMES,
  GANTT_SCALES,
  GANTT_SCALE_KEY,
} from '../../shared/constants/gantt.constants';
import { MANAGER_ROLES } from '../../shared/constants/projects.constants';
import type { GanttRow, GanttScale } from '../../shared/interfaces/gantt.interface';
import type {
  GanttIssue,
  GanttProject,
  WorkloadPerson,
} from '../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { fileNameOf, saveBlob } from '../../shared/utils/file.utils';
import {
  dayDiff,
  ganttBar,
  ganttColumns,
  ganttRows,
  hoursText,
  loadCell,
  mondayOfIso,
  shiftDates,
} from '../../shared/utils/gantt.utils';
import { addDays, apiMessage, todayIso } from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import { dateTimeText, formatDuration } from '../../shared/utils/time.utils';
import { VocabularyService } from '../../shared/services/vocabulary.service';
import type { SelectOption } from '@mr/ui';
import { CompanyPickerComponent } from '../../shared/components/company-picker/company-picker.component';
import { CompanyScopeService } from '../../shared/services/company-scope.service';

interface Drag {
  key: string;
  mode: 'move' | 'end';
  x: number;
  days: number;
}

function savedScale(): GanttScale {
  try {
    const v = localStorage.getItem(GANTT_SCALE_KEY);
    return GANTT_SCALES.some((s) => s.id === v) ? (v as GanttScale) : 'week';
  } catch {
    return 'week';
  }
}

function periodOf(scale: GanttScale, today = todayIso()) {
  const weeks = GANTT_SCALES.find((s) => s.id === scale)!.weeks;
  const from = addDays(mondayOfIso(today), -7);
  return { from, to: addDays(from, weeks * 7 - 1) };
}

/**
 * «Завантаження»: the Gantt chart of the projects (project → epic → story / task / bug → subtask) and the load of
 * the people by the columns against their weekly norm. A lead moves the bars to change the dates of the issues.
 */
@Component({
  selector: 'app-workload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyPickerComponent,
    RouterLink,
    UiDateInputComponent,
    UiPageLoaderComponent,
    UiAvatarComponent,
    TypeIconComponent,
    UiSelectComponent,
    PeopleReportComponent,
    UiButtonComponent,
    UiIconButtonComponent,
  ],
  templateUrl: './workload.component.html',
  host: { '(document:pointermove)': 'dragMove($event)', '(document:pointerup)': 'dragEnd()' },
})
export class WorkloadComponent {
  /** The main administrator has no company: this page of one company waits for his choice (never a 409). */
  protected readonly scope = inject(CompanyScopeService);
  private readonly vocabulary = inject(VocabularyService);
  /** The words of the company («епік · історія» of IT, «робота · ділянка» of an audit firm). */
  protected readonly words = this.vocabulary.words;
  private readonly api = inject(ProjectsApiService);
  private readonly toast = inject(UiToastService);
  private readonly router = inject(Router);
  private readonly workspace = inject(WorkspaceService);
  private readonly session = inject(SessionService);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  protected readonly scales = GANTT_SCALES;
  protected readonly scale = signal<GanttScale>(savedScale());
  protected readonly from = signal(periodOf(this.scale()).from);
  protected readonly to = signal(periodOf(this.scale()).to);
  protected readonly project = signal('');
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  protected readonly drag = signal<Drag | null>(null);
  protected readonly report = signal<string[] | null>(null);
  protected readonly exporting = signal(false);
  protected readonly labelWidth = 300;

  private readonly filter = computed(() => {
    const ok = /^\d{4}-\d{2}-\d{2}$/;
    const from = ok.test(this.from()) ? this.from() : undefined;
    const to = ok.test(this.to()) && (!from || this.to() >= from) ? this.to() : undefined;
    return { from, to, projects: this.project() ? [this.project()] : undefined };
  });
  protected readonly data = resource({
    params: () => this.scope.params() && { ...this.scope.params(), ...this.filter() },
    loader: ({ params: { from, to, projects } }) => this.api.workload({ from, to, projects }),
  });
  protected readonly view = computed(() => loaded(this.data) ?? null);
  protected readonly loading = delayedBusy(
    computed(() => !this.scope.missing() && !this.data.error() && !this.view()),
  );

  protected readonly dayPx = computed(() => GANTT_SCALES.find((s) => s.id === this.scale())!.dayPx);
  protected readonly columns = computed(() => {
    const v = this.view();
    return v ? ganttColumns(v.from, v.to, this.scale()) : [];
  });
  protected readonly trackWidth = computed(() => {
    const v = this.view();
    return v ? (dayDiff(v.from, v.to) + 1) * this.dayPx() : 0;
  });
  /** The months above the columns of the «Дні» and «Тижні» scales. */
  protected readonly groups = computed(() => {
    if (this.scale() !== 'day' && this.scale() !== 'week') return [];
    const out: { label: string; width: number }[] = [];
    for (const c of this.columns()) {
      const label = `${GANTT_MONTH_NAMES[+c.start.slice(5, 7) - 1]} ${c.start.slice(0, 4)}`;
      const width = c.days * this.dayPx();
      const last = out.at(-1);
      if (last?.label === label) last.width += width;
      else out.push({ label, width });
    }
    return out;
  });
  protected readonly rows = computed(() => {
    const v = this.view();
    return v
      ? ganttRows(v.projects, this.collapsed()).filter(
          (r) => r.kind === 'project' || r.issue.end !== null,
        )
      : [];
  });
  /** Issues with no due date and no deadline of the project — under the chart. */
  protected readonly undated = computed(() =>
    (this.view()?.projects ?? []).flatMap((p) =>
      p.issues.filter((i) => i.end === null).map((i) => ({ p, i })),
    ),
  );
  protected readonly todayLeft = computed(() => {
    const v = this.view();
    if (!v || v.today < v.from || v.today > v.to) return null;
    return dayDiff(v.from, v.today) * this.dayPx() + this.dayPx() / 2;
  });
  protected readonly projectItems = computed<SelectOption[]>(() => [
    { value: '', label: 'Усі проєкти' },
    ...this.workspace
      .projects()
      .filter((p) => !p.archived)
      .map((p) => ({ value: p.key, label: p.name, hint: p.key, dot: p.color })),
  ]);
  protected readonly canReport = computed(() => {
    const me = this.session.user();
    return (
      !!me &&
      (MANAGER_ROLES.includes(me.role) ||
        this.workspace.projects().some((p) => p.lead?.id === me.id))
    );
  });

  protected readonly hoursText = hoursText;
  protected readonly formatDuration = formatDuration;
  protected readonly dateTimeText = dateTimeText;

  protected setScale(scale: GanttScale) {
    this.scale.set(scale);
    const p = periodOf(scale);
    this.from.set(p.from);
    this.to.set(p.to);
    try {
      localStorage.setItem(GANTT_SCALE_KEY, scale);
    } catch {
      // the scale is not remembered
    }
  }

  protected toggle(key: string) {
    const next = new Set(this.collapsed());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.collapsed.set(next);
  }

  protected toToday() {
    const left = this.todayLeft();
    const el = this.scroller()?.nativeElement;
    if (left === null || !el) return;
    el.scrollTo({ left: Math.max(0, left - el.clientWidth / 3), behavior: 'smooth' });
  }

  protected barOf(row: GanttRow) {
    const v = this.view()!;
    if (row.kind === 'project')
      return ganttBar(v.from, v.to, row.project.start, row.project.deadlineDate, this.dayPx());
    const d = this.drag();
    const dates =
      d && d.key === row.issue.key && d.days
        ? shiftDates(row.issue.start, row.issue.end, d.days, d.mode)
        : { startDate: row.issue.start, dueDate: row.issue.end };
    return ganttBar(v.from, v.to, dates.startDate, dates.dueDate, this.dayPx());
  }

  protected deadlineLeft(p: GanttProject): number | null {
    const v = this.view()!;
    if (!p.deadlineDate || p.deadlineDate < v.from || p.deadlineDate > v.to) return null;
    return dayDiff(v.from, p.deadlineDate) * this.dayPx() + this.dayPx() / 2;
  }

  protected barLabel(p: GanttProject, i: GanttIssue): string {
    const time = i.time.estimate
      ? `, ${formatDuration(i.time.spent)} з ${formatDuration(i.time.estimate)}`
      : '';
    const move = p.canEdit ? '. Стрілки — зсунути на день, Shift+стрілки — змінити термін' : '';
    return `${i.key} ${i.title}: ${dateTimeText(i.start, i.startTime)} – ${dateTimeText(i.end, i.dueTime)}, ${i.progress}%${time}${i.overdue ? ', прострочено' : ''}${move}`;
  }

  protected dragStart(event: PointerEvent, p: GanttProject, i: GanttIssue, mode: 'move' | 'end') {
    if (!p.canEdit || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.drag.set({ key: i.key, mode, x: event.clientX, days: 0 });
  }

  protected dragMove(event: PointerEvent) {
    const d = this.drag();
    if (!d) return;
    const days = Math.round((event.clientX - d.x) / this.dayPx());
    if (days !== d.days) this.drag.set({ ...d, days });
  }

  protected async dragEnd() {
    const d = this.drag();
    if (!d) return;
    this.drag.set(null);
    const issue = this.findIssue(d.key);
    if (!issue) return;
    if (!d.days) {
      if (d.mode === 'move') void this.router.navigate(['/i', d.key]);
      return;
    }
    await this.save(issue, shiftDates(issue.start, issue.end, d.days, d.mode));
  }

  protected async nudge(event: KeyboardEvent, p: GanttProject, i: GanttIssue) {
    if (event.key === 'Enter') return void this.router.navigate(['/i', i.key]);
    if (!p.canEdit || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    await this.save(
      i,
      shiftDates(
        i.start,
        i.end,
        event.key === 'ArrowLeft' ? -1 : 1,
        event.shiftKey ? 'end' : 'move',
      ),
    );
  }

  private findIssue(key: string): GanttIssue | undefined {
    return this.view()
      ?.projects.flatMap((p) => p.issues)
      .find((i) => i.key === key);
  }

  private async save(issue: GanttIssue, dates: { startDate: string; dueDate: string }) {
    try {
      await this.api.updateIssue(issue.key, dates);
      this.toast.success(
        `${issue.key}: ${dateTimeText(dates.startDate, null)} – ${dateTimeText(dates.dueDate, null)}`,
      );
      this.data.reload();
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося змінити дати'));
    }
  }

  protected cell(person: WorkloadPerson, index: number) {
    return loadCell(person, this.columns()[index]!);
  }

  protected canNorm(person: WorkloadPerson): boolean {
    return !!this.view()?.canEditNorms || person.id === this.session.user()?.id;
  }

  protected async setNorm(person: WorkloadPerson, raw: string) {
    const hours = Number(raw);
    if (!Number.isInteger(hours) || hours < 0 || hours > 80 || hours === person.weekHours) return;
    try {
      await this.api.setWeekHours(person.id, hours);
      this.toast.success(`${person.fullName}: норма ${hours} год/тиж.`);
      this.data.reload();
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося змінити норму'));
    }
  }

  protected async exportXlsx() {
    this.exporting.set(true);
    try {
      const { blob, disposition } = await this.api.file(this.api.workloadExportUrl(this.filter()));
      saveBlob(blob, fileNameOf(disposition, 'Завантаження.xlsx'));
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося завантажити .xlsx'));
    } finally {
      this.exporting.set(false);
    }
  }

  protected errorText(err: unknown): string {
    return apiMessage(err, 'Спробуйте оновити сторінку');
  }
}
