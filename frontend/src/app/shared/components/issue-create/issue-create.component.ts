import {
  UiAlertComponent,
  UiButtonComponent,
  UiChipComponent,
  UiDateInputComponent,
  UiModalComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { DurationInputComponent } from '../duration-input/duration-input.component';
import { PointsPickerComponent } from '../points-picker/points-picker.component';
import { splitDateTime } from '../../utils/time.utils';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { NEW_ISSUE_TYPES, PRIORITIES } from '../../constants/projects.constants';
import {
  ISSUE_LABEL_MAX,
  ISSUE_LABELS_MAX,
  ISSUE_LABEL_SUGGESTIONS,
} from '../../constants/issue-create.constants';
import type { IssuePriority, IssueType } from '../../interfaces/project.interface';
import { IssueCreateService } from '../../services/issue-create.service';
import { ProjectsApiService } from '../../services/projects-api.service';
import { SessionService } from '../../services/session.service';
import { WorkspaceService } from '../../services/workspace.service';
import { addLabel, labelSuggestions } from '../../utils/issue-create.utils';
import {
  epicOptions,
  personOptions,
  priorityOptions,
  statusOptions,
  typeOptions,
} from '../../utils/options.utils';
import { apiMessage, labelColor } from '../../utils/projects.utils';
import { loaded } from '../../utils/resource.utils';
import { VocabularyService } from '../../services/vocabulary.service';
import type { SelectOption } from '@mr/ui';

/**
 * «Створити задачу» (as in Jira): the project, the type, the title, the description, the assignee, the priority,
 * the status, the epic, the due date, the labels and — in Scrum — the points. «Створити ще одну» keeps the window
 * open with the same settings for the next issue. Ctrl + Enter creates.
 */
@Component({
  selector: 'app-issue-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiModalComponent,
    UiSelectComponent,
    UiAlertComponent,
    PointsPickerComponent,
    DurationInputComponent,
    UiDateInputComponent,
    UiButtonComponent,
    UiChipComponent,
  ],
  templateUrl: './issue-create.component.html',
})
export class IssueCreateComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly router = inject(Router);
  private readonly toasts = inject(UiToastService);
  private readonly workspace = inject(WorkspaceService);
  private readonly session = inject(SessionService);
  protected readonly dialog = inject(IssueCreateService);

  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  protected readonly labelColor = labelColor;
  private readonly vocabulary = inject(VocabularyService);
  /** The words of the company: «Епік» / «Робота» / «Справа»…; story points only where they are a thing (IT). */
  protected readonly words = this.vocabulary.words;
  protected readonly typeItems = computed(() => typeOptions(NEW_ISSUE_TYPES, this.words().types));
  protected readonly priorityItems = priorityOptions(PRIORITIES);

  /** The projects one may add to: open ones; the one of the page first. */
  protected readonly projectItems = computed<SelectOption[]>(() =>
    this.workspace
      .projects()
      .filter((p) => !p.archived && p.canEdit)
      .map((p) => ({ value: p.key, label: p.name, hint: p.key, dot: p.color })),
  );

  /** The project of the request (or of the page) when one may add to it, otherwise the first open one. */
  protected readonly projectKey = linkedSignal(() => {
    const keys = this.projectItems().map((o) => o.value);
    const wanted = this.dialog.request()?.projectKey ?? this.workspace.current()?.key;
    return wanted && keys.includes(wanted) ? wanted : (keys[0] ?? '');
  });
  protected readonly board = resource({
    params: () => (this.projectKey() ? { key: this.projectKey() } : undefined),
    loader: ({ params }) => this.api.board(params.key),
  });

  /** The type: of the request («Додати дочірню задачу» — a subtask), otherwise a task. */
  protected readonly type = linkedSignal<IssueType>(() => this.dialog.request()?.type ?? 'task');
  /** The parent of a subtask (a story, a task, a bug of the project) — set by the page it was opened from. */
  protected readonly parentKey = linkedSignal(() => {
    const request = this.dialog.request();
    return request?.projectKey === this.projectKey() ? (request.parentKey ?? '') : '';
  });
  protected readonly parentItems = computed<SelectOption[]>(() =>
    (loaded(this.board)?.columns ?? [])
      .flatMap((c) => c.cards)
      .filter((c) => c.type !== 'epic' && c.type !== 'subtask')
      .map((c) => ({ value: c.key, label: c.title, hint: c.key })),
  );
  protected readonly estimate = signal<number | null>(null);
  protected readonly start = signal('');
  private readonly estimateField = viewChild(DurationInputComponent);
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly assigneeId = signal('');
  protected readonly priority = signal<IssuePriority>('medium');
  /** The column the window was opened from — while the project is the same; otherwise the first one. */
  protected readonly columnId = linkedSignal(() => {
    const columns = loaded(this.board)?.columns ?? [];
    const request = this.dialog.request();
    const preset = request?.projectKey === this.projectKey() ? request.columnId : null;
    return columns.some((c) => c.id === preset) ? preset! : (columns[0]?.id ?? '');
  });
  protected readonly epicKey = linkedSignal({ source: this.projectKey, computation: () => '' });
  protected readonly dueDate = signal('');
  protected readonly storyPoints = signal<number | null>(null);
  protected readonly labels = linkedSignal<string, string[]>({
    source: this.projectKey,
    computation: () => [],
  });
  protected readonly labelDraft = signal('');
  protected readonly another = signal(false);

  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly titleError = signal('');

  protected readonly project = computed(() => loaded(this.board)?.project ?? null);
  protected readonly statusItems = computed(() => statusOptions(loaded(this.board)?.columns ?? []));
  protected readonly epicItems = computed(() =>
    epicOptions(loaded(this.board)?.epics ?? [], this.words().noParent),
  );
  protected readonly assigneeItems = computed(() =>
    personOptions(loaded(this.board)?.people ?? [], 'Не призначено'),
  );
  protected readonly suggestions = computed(() =>
    labelSuggestions(
      this.project()?.labels ?? [],
      this.labels(),
      this.labelDraft(),
      ISSUE_LABEL_SUGGESTIONS,
    ),
  );
  protected readonly isScrum = computed(() => this.project()?.type === 'scrum');
  protected readonly canAssignMe = computed(() => {
    const me = this.session.user()?.id;
    return !!me && me !== this.assigneeId() && this.assigneeItems().some((o) => o.value === me);
  });

  constructor() {
    void this.workspace.load();
    // the window opens on the title
    effect(() => {
      const input = this.titleInput();
      if (input) untracked(() => setTimeout(() => input.nativeElement.focus()));
    });
  }

  protected assignMe() {
    const me = this.session.user()?.id;
    if (me) this.assigneeId.set(me);
  }

  protected labelKey(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.takeLabel(this.labelDraft());
    } else if (event.key === 'Backspace' && !this.labelDraft() && this.labels().length) {
      this.labels.update((list) => list.slice(0, -1));
    }
  }

  protected takeLabel(text: string) {
    const next = addLabel(this.labels(), text, ISSUE_LABEL_MAX, ISSUE_LABELS_MAX);
    if (next) this.labels.set(next);
    this.labelDraft.set('');
  }

  protected removeLabel(label: string) {
    this.labels.update((list) => list.filter((l) => l !== label));
  }

  protected formKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void this.submit();
    }
  }

  protected async submit() {
    const key = this.projectKey();
    const title = this.title().trim();
    this.titleError.set(title ? '' : 'Вкажіть назву задачі');
    if (!title) return this.titleInput()?.nativeElement.focus();
    if (!key || this.saving()) return;
    if (this.labelDraft().trim()) this.takeLabel(this.labelDraft());
    const estimate = this.estimateField()?.current() ?? this.estimate();
    const start = splitDateTime(this.start());
    const due = splitDateTime(this.dueDate());
    if (estimate === 'invalid' || start === 'invalid' || due === 'invalid') {
      this.error.set(
        estimate === 'invalid'
          ? 'Оцінка в годинах — наприклад, «2г 30хв» або «1д»'
          : 'Некоректна дата — ДД.ММ.РРРР ГГ:ХХ',
      );
      return;
    }
    if (this.type() === 'subtask' && !this.parentKey()) {
      const t = this.words().types;
      this.error.set(
        `«${t.subtask}» належить до «${t.story}», «${t.task}» або «${t.bug}» — оберіть батьківську картку`,
      );
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const top = !!this.dialog.request()?.top;
    try {
      const issue = await this.api.createIssue(key, {
        title,
        type: this.type(),
        columnId: this.columnId() || undefined,
        top,
        priority: this.priority(),
        assigneeId: this.assigneeId() || null,
        description: this.description().trim() || undefined,
        labels: this.labels(),
        dueDate: due.date,
        dueTime: due.time,
        startDate: start.date,
        startTime: start.time,
        storyPoints: this.storyPoints(),
        estimateMinutes: estimate,
        parentKey:
          this.type() === 'subtask'
            ? this.parentKey()
            : this.type() !== 'epic' && this.epicKey()
              ? this.epicKey()
              : null,
      });
      this.dialog.done(key, issue, top);
      this.toasts.success(`Задачу ${issue.key} створено`, {
        action: { label: 'Відкрити', run: () => void this.router.navigate(['/i', issue.key]) },
      });
      if (this.another()) {
        // the same project, type, people and status — a new title
        this.title.set('');
        this.description.set('');
        this.titleInput()?.nativeElement.focus();
      } else {
        this.dialog.close();
      }
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося створити задачу'));
    } finally {
      this.saving.set(false);
    }
  }
}
