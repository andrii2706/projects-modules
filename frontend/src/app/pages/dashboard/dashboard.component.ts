import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PeopleReportComponent } from '../../shared/components/people-report/people-report.component';
import { TypeIconComponent } from '../../shared/components/type-icon/type-icon.component';
import {
  DASHBOARD_DEFAULT_DAYS,
  DASHBOARD_PERIODS,
} from '../../shared/constants/dashboard.constants';
import { CATEGORY_COLORS } from '../../shared/constants/projects.constants';
import type { DashboardProject } from '../../shared/interfaces/dashboard.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import {
  alertText,
  daysText,
  deltaText,
  lastActivityText,
  share,
  stageColors,
  weekLabel,
} from '../../shared/utils/dashboard.utils';
import { apiMessage, plural, todayIso } from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import {
  delayedBusy,
  UiAvatarComponent,
  UiButtonComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
} from '@mr/ui';
import type { SelectOption } from '@mr/ui';
import { CompanyPickerComponent } from '../../shared/components/company-picker/company-picker.component';
import { CompanyScopeService } from '../../shared/services/company-scope.service';

/**
 * The dashboard of a lead: the numbers of the period, his projects by stages (the columns of each board), the people
 * by projects (how many of their issues are at each stage), the finished issues by weeks, what needs attention.
 * A manager of the legal entity sees every project of it.
 */
@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyPickerComponent,
    UiPageLoaderComponent,
    RouterLink,
    UiSelectComponent,
    UiAvatarComponent,
    TypeIconComponent,
    PeopleReportComponent,
    UiButtonComponent,
  ],
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  /** The main administrator has no company: this page of one company waits for his choice (never a 409). */
  protected readonly scope = inject(CompanyScopeService);
  private readonly api = inject(ProjectsApiService);

  protected readonly periods = DASHBOARD_PERIODS;
  protected readonly project = signal('');
  protected readonly assignee = signal('');
  protected readonly days = signal<number>(DASHBOARD_DEFAULT_DAYS);

  protected readonly data = resource({
    params: () =>
      this.scope.params() && {
        ...this.scope.params(),
        project: this.project(),
        assignee: this.assignee(),
        days: this.days(),
      },
    loader: ({ params: { project, assignee, days } }) =>
      this.api.dashboard({ project, assignee, days }),
  });
  protected readonly view = computed(() => loaded(this.data) ?? null);

  protected readonly projectItems = computed<SelectOption[]>(() => [
    { value: '', label: 'Усі мої проєкти' },
    ...(this.view()?.options.projects ?? []).map((p) => ({
      value: p.key,
      label: p.name,
      hint: p.key,
      dot: p.color,
    })),
  ]);
  protected readonly personItems = computed<SelectOption[]>(() => [
    { value: '', label: 'Усі виконавці' },
    ...(this.view()?.options.people ?? []).map((p) => ({
      value: p.id,
      label: p.fullName,
      person: p.fullName,
    })),
  ]);

  protected readonly today = todayIso();
  protected readonly categoryColors = CATEGORY_COLORS;
  protected readonly share = share;
  protected readonly daysText = daysText;
  protected readonly weekLabel = weekLabel;
  protected readonly alertText = alertText;
  protected readonly plural = plural;

  protected readonly delta = computed(() => {
    const v = this.view();
    return v ? deltaText(v.kpi.done, v.kpi.donePrev, v.days) : '';
  });
  /** The colours of the stages of every project, by key. */
  protected readonly colors = computed(() => {
    const map = new Map<string, string[]>();
    for (const p of this.view()?.projects ?? []) map.set(p.key, stageColors(p.stages));
    return map;
  });
  protected readonly weekMax = computed(() =>
    Math.max(1, ...(this.view()?.weekly ?? []).map((w) => w.done)),
  );

  protected lastText(iso: string | null): string {
    return lastActivityText(iso, this.today);
  }

  protected stale(iso: string | null): boolean {
    const text = this.lastText(iso);
    return text !== 'сьогодні' && text !== 'вчора';
  }

  protected percent(p: DashboardProject): number {
    return Math.round(share(p.done, p.total));
  }

  protected sum(row: readonly number[] | undefined): number {
    return (row ?? []).reduce((n, x) => n + x, 0);
  }

  protected stagesLabel(p: DashboardProject): string {
    return `Стадії ${p.name}: ${p.stages.map((s) => `${s.name} ${s.count}`).join(', ')}`;
  }

  protected cellLabel(name: string, p: DashboardProject, row: readonly number[]): string {
    return `${name} у ${p.key}: ${p.stages.map((s, i) => `${s.name} ${row[i] ?? 0}`).join(', ')}`;
  }

  protected weeksLabel(): string {
    const weeks = this.view()?.weekly ?? [];
    return `Завершено за тижнями: ${weeks.map((w) => `${weekLabel(w.week)} — ${w.done}`).join(', ')}`;
  }

  protected errorText(error: unknown): string {
    return apiMessage(error, 'Не вдалося завантажити дашборд');
  }
  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  /** «PDF по працівниках» is open. */
  protected readonly report = signal(false);
  protected readonly loading = delayedBusy(
    computed(() => !this.scope.missing() && !this.data.error() && !this.view()),
  );
}
