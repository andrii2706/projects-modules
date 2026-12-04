import { dateTimeText, deadlineState, todayIso as today } from '../../shared/utils/time.utils';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TypeIconComponent } from '../../shared/components/type-icon/type-icon.component';
import { CompanyPickerComponent } from '../../shared/components/company-picker/company-picker.component';
import { CompanyScopeService } from '../../shared/services/company-scope.service';
import { CATEGORY_CHIPS } from '../../shared/constants/projects.constants';
import type { ProjectListItem, ProjectType } from '../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { VocabularyService } from '../../shared/services/vocabulary.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { canManageAccess } from '../../shared/utils/access.utils';
import { isMainAdmin } from '../../shared/utils/admin.utils';
import {
  apiMessage,
  dueState,
  eventText,
  plural,
  relativeTime,
  shortDate,
  todayIso,
} from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import {
  UiAvatarComponent,
  UiButtonLinkDirective,
  UiChipComponent,
  UiIconComponent,
  UiSkeletonListComponent,
} from '@mr/ui';

/**
 * «Проєкти» (the mock Main): the recent boards as tiles (Trello), every project as a table (Jira),
 * «Мені призначено», the notifications and the templates of a new project.
 */
@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSkeletonListComponent,
    UiIconComponent,
    RouterLink,
    TypeIconComponent,
    UiAvatarComponent,
    UiButtonLinkDirective,
    UiChipComponent,
    CompanyPickerComponent,
  ],
  templateUrl: './home.component.html',
})
export class HomeComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly workspace = inject(WorkspaceService);

  private readonly vocabulary = inject(VocabularyService);
  private readonly session = inject(SessionService);
  /** The words of the company (IT — Scrum and Kanban; an audit firm — clients, works, procedures…). */
  protected readonly words = this.vocabulary.words;
  protected readonly typeLabels = computed(() => this.words().projectTypes);
  protected readonly chips = CATEGORY_CHIPS;
  protected readonly templates = computed(() => this.words().templates.slice(0, 4));
  protected readonly eventText = (e: Parameters<typeof eventText>[0]) => eventText(e, this.words());
  /** A head has not said yet how the company works — the hint to choose it (the words follow). */
  protected readonly askIndustry = computed(
    () =>
      !this.vocabulary.chosen() &&
      canManageAccess(this.session.user()) &&
      !isMainAdmin(this.session.user()),
  );
  protected readonly plural = plural;
  protected readonly relativeTime = relativeTime;
  protected readonly shortDate = shortDate;
  protected readonly today = todayIso();
  protected readonly dueState = dueState;

  /** The main administrator: every company, or the one he chose (the requests name it). */
  protected readonly scope = inject(CompanyScopeService);
  protected readonly home = resource({
    params: () => ({ company: this.scope.selected() }),
    loader: () => this.api.home(),
  });
  protected readonly all = resource({
    params: () => ({ company: this.scope.selected() }),
    loader: () => this.api.projects(),
  });

  protected readonly search = signal('');
  protected readonly type = signal<ProjectType | 'all'>('all');
  protected readonly showArchived = signal(false);
  protected readonly error = signal('');
  /** The kinds of the projects of the company (Scrum — only for IT or where such projects are). */
  protected readonly kinds = computed<ProjectType[]>(() => {
    const own = this.words().newProjectTypes;
    return this.counts().scrum && !own.includes('scrum') ? ['scrum', ...own] : own;
  });
  protected readonly typeChips = computed<{ id: ProjectType | 'all'; label: string }[]>(() => [
    { id: 'all', label: 'Усі' },
    ...this.kinds().map((id) => ({ id, label: this.words().projectTypes[id] })),
  ]);
  /** «Scrum: 2 · Kanban: 1 · Список: 3» in the words of the company. */
  protected readonly kindsText = computed(() =>
    this.kinds()
      .map((k) => `${this.words().projectTypes[k]}: ${this.counts()[k]}`)
      .join(' · '),
  );

  protected readonly projects = computed(() => {
    const q = this.search().trim().toLowerCase();
    return (loaded(this.all) ?? []).filter(
      (p) =>
        (this.showArchived() || !p.archived) &&
        (this.type() === 'all' || p.type === this.type()) &&
        (!q || p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q)),
    );
  });
  protected readonly counts = computed(() => {
    const list = (loaded(this.all) ?? []).filter((p) => !p.archived);
    return {
      total: list.length,
      scrum: list.filter((p) => p.type === 'scrum').length,
      kanban: list.filter((p) => p.type === 'kanban').length,
      list: list.filter((p) => p.type === 'list').length,
      archived: (loaded(this.all) ?? []).length - list.length,
    };
  });

  constructor() {
    this.workspace.current.set(null);
    effect(() => {
      const list = loaded(this.all);
      if (list) this.workspace.set(list);
    });
  }

  protected apiText(error: unknown): string {
    return apiMessage(error, 'Не вдалося завантажити проєкти');
  }

  protected progressText(p: ProjectListItem): string {
    if (p.type === 'kanban' && p.wipLimit) return `У роботі ${p.inProgress} з ${p.wipLimit}`;
    return p.inProgress ? `У роботі ${p.inProgress}` : '—';
  }

  protected async toggleStar(p: ProjectListItem, event: Event) {
    event.preventDefault();
    event.stopPropagation();
    this.error.set('');
    const on = !p.starred;
    const flip = (list: ProjectListItem[] | undefined) =>
      list?.map((x) => (x.key === p.key ? { ...x, starred: on } : x));
    this.all.update(flip);
    this.home.update((h) => (h ? { ...h, recent: flip(h.recent)! } : h));
    this.workspace.starred(p.key, on);
    try {
      await this.api.star(p.key, on);
    } catch (err) {
      this.error.set(apiMessage(err));
      this.all.update((list) => list?.map((x) => (x.key === p.key ? { ...x, starred: !on } : x)));
      this.workspace.starred(p.key, !on);
    }
  }

  protected readonly dateTimeText = dateTimeText;
  private readonly todayDate = today();
  /** How far the deadline of a project is (the open ones; a finished project has nothing to remind of). */
  protected deadlineOf(p: { deadlineDate: string | null; progress: number }) {
    if (p.progress >= 100 && p.deadlineDate) return { text: 'готово', tone: 'ok' as const };
    return deadlineState(p.deadlineDate, this.todayDate);
  }
}
