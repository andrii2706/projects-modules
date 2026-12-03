import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  delayedBusy,
  UiAvatarComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiConfirmService,
  UiDateInputComponent,
  UiIconButtonComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { DurationInputComponent } from '../../shared/components/duration-input/duration-input.component';
import { LogWorkComponent } from '../../shared/components/log-work/log-work.component';
import { VocabularyService } from '../../shared/services/vocabulary.service';
import { PointsPickerComponent } from '../../shared/components/points-picker/points-picker.component';
import { IssueCreateService } from '../../shared/services/issue-create.service';
import {
  dateTimeText,
  formatDuration,
  joinDateTime,
  splitDateTime,
  timeBar,
} from '../../shared/utils/time.utils';
import { TypeIconComponent } from '../../shared/components/type-icon/type-icon.component';
import {
  CATEGORY_CHIPS,
  ISSUE_TYPES,
  PALETTE,
  PRIORITIES,
  PRIORITY_LABELS,
  PRIORITY_COLORS,
  PRIORITY_MARKS,
} from '../../shared/constants/projects.constants';
import type {
  CommentView,
  IssueChanges,
  IssuePriority,
  IssueType,
  IssueView,
  WorklogsView,
  WorklogView,
} from '../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import {
  apiMessage,
  dueState,
  eventText,
  labelColor,
  relativeTime,
  todayIso,
  uaDate,
} from '../../shared/utils/projects.utils';
import {
  epicOptions,
  personOptions,
  priorityOptions,
  statusOptions,
  typeOptions,
} from '../../shared/utils/options.utils';
import { loaded } from '../../shared/utils/resource.utils';

/**
 * The card of an issue (the mock Issue): the description, the checklist, subtasks, comments and the history on
 * the left; status, assignee, priority, epic, labels, points, due date and the cover on the right. Every field
 * is saved as soon as it changes.
 */
@Component({
  selector: 'app-issue',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiPageLoaderComponent,
    RouterLink,
    TypeIconComponent,
    UiAvatarComponent,
    UiSelectComponent,
    PointsPickerComponent,
    DurationInputComponent,
    UiDateInputComponent,
    LogWorkComponent,
    UiButtonComponent,
    UiButtonLinkDirective,
    UiIconButtonComponent,
  ],
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
  templateUrl: './issue.component.html',
})
export class IssueComponent {
  private readonly toast = inject(UiToastService);
  private readonly dialogs = inject(UiConfirmService);
  private readonly api = inject(ProjectsApiService);
  private readonly router = inject(Router);
  private readonly workspace = inject(WorkspaceService);
  protected readonly session = inject(SessionService);

  /** «ПВ-214» from the address. */
  readonly ref = input.required<string>();

  private readonly vocabulary = inject(VocabularyService);
  /** The words of the company: «Епік» / «Робота» / «Справа»…; story points only for IT. */
  protected readonly words = this.vocabulary.words;
  protected readonly types = ISSUE_TYPES;
  protected readonly priorities = PRIORITIES;
  protected readonly priorityLabels = PRIORITY_LABELS;
  protected readonly priorityMarks = PRIORITY_MARKS;
  protected readonly priorityColor = (p: IssuePriority) => PRIORITY_COLORS[p];
  protected readonly chips = CATEGORY_CHIPS;
  protected readonly palette = PALETTE;
  protected readonly labelColor = labelColor;
  protected readonly eventText = (e: Parameters<typeof eventText>[0]) => eventText(e, this.words());
  protected readonly relativeTime = relativeTime;
  protected readonly uaDate = uaDate;
  protected readonly dueState = dueState;
  protected readonly today = todayIso();

  protected readonly issue = resource({
    params: () => ({ ref: this.ref() }),
    loader: ({ params }) => this.api.issue(params.ref),
  });
  protected readonly editable = computed(() => !!loaded(this.issue)?.canEdit);

  protected readonly error = signal('');
  protected readonly watchBusy = signal(false);

  protected watcherNames(i: IssueView): string {
    return i.watchers.map((w) => w.fullName).join(', ');
  }

  /** «Стежу» / «Стежити»: the letters about this issue. */
  protected async toggleWatch(i: IssueView) {
    if (this.watchBusy()) return;
    this.watchBusy.set(true);
    try {
      const { watching } = await this.api.watch(i.key, !i.watching);
      const me = this.session.user();
      this.issue.update((v) =>
        v && me
          ? {
              ...v,
              watching,
              watchers: watching
                ? [
                    ...v.watchers.filter((w) => w.id !== me.id),
                    { id: me.id, fullName: me.fullName },
                  ]
                : v.watchers.filter((w) => w.id !== me.id),
            }
          : v,
      );
      this.toast.info(
        watching ? `Листи про ${i.key} приходитимуть вам` : `Листів про ${i.key} більше не буде`,
      );
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося змінити'));
    } finally {
      this.watchBusy.set(false);
    }
  }
  protected readonly saving = signal(false);
  protected readonly editingTitle = signal(false);
  protected readonly titleDraft = signal('');
  protected readonly editingDescription = signal(false);
  protected readonly descriptionDraft = signal('');
  protected readonly labelDraft = signal('');
  protected readonly itemDraft = signal('');
  protected readonly childDraft = signal('');
  protected readonly commentDraft = signal('');
  protected readonly editingComment = signal<string | null>(null);
  protected readonly commentEdit = signal('');
  protected readonly tab = signal<'all' | 'comments' | 'history' | 'worklog'>('comments');
  /** «Нові вгорі» / «Старі вгорі» of «Активність». */
  protected readonly newestFirst = signal(true);
  protected readonly logOpen = signal(false);
  /** The row of input in «Дочірні задачі» (Enter creates). */
  protected readonly childInline = signal(false);
  protected readonly moreOpen = signal(false);
  protected readonly fmt = formatDuration;
  protected readonly dateTimeText = dateTimeText;
  protected readonly joinDateTime = joinDateTime;
  private readonly issueCreate = inject(IssueCreateService);

  /** The work log — loaded when its tab (or «Усе») is open, with the work of the child issues. */
  protected readonly worklogs = resource({
    params: () =>
      this.tab() === 'worklog' || this.tab() === 'all' ? { ref: this.ref() } : undefined,
    loader: ({ params }) => this.api.worklogs(params.ref, true),
  });

  /** The bar of «Облік часу»: the issue with its child issues. */
  protected readonly bar = computed(() => {
    const t = loaded(this.issue)?.tracking.total;
    return t ? timeBar(t.spent, t.remaining, t.estimate) : { spent: 0, over: 0, left: 0 };
  });

  /** «Дочірні задачі»: the shares finished and in progress. */
  protected readonly childProgress = computed(() => {
    const children = loaded(this.issue)?.children ?? [];
    const n = children.length || 1;
    const done = children.filter((c) => c.category === 'done').length;
    const progress = children.filter((c) => c.category === 'progress').length;
    return {
      done: (done / n) * 100,
      progress: (progress / n) * 100,
      percent: Math.round((done / n) * 100),
    };
  });

  /** «Усе»: comments, changes and the time logged — one list by time. */
  protected readonly activity = computed(() => {
    const i = loaded(this.issue);
    if (!i) return [];
    const tab = this.tab();
    const logs = this.worklogs.hasValue() ? this.worklogs.value()!.items : [];
    const items: { at: string; kind: 'comment' | 'event' | 'log'; id: string }[] = [];
    if (tab === 'all' || tab === 'comments') {
      for (const c of i.commentList) items.push({ at: c.createdAt, kind: 'comment', id: c.id });
    }
    if (tab === 'all' || tab === 'history') {
      for (const e of i.history) {
        if (tab === 'all' && (e.kind === 'comment' || e.kind === 'worklog')) continue;
        items.push({ at: e.at, kind: 'event', id: e.id });
      }
    }
    if (tab === 'all' || tab === 'worklog') {
      for (const w of logs) items.push({ at: `${w.date}T${w.time}`, kind: 'log', id: w.id });
    }
    items.sort((a, b) =>
      this.newestFirst() ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at),
    );
    return items;
  });
  protected commentOf(id: string) {
    return loaded(this.issue)?.commentList.find((c) => c.id === id) ?? null;
  }
  protected eventOf(id: string) {
    return loaded(this.issue)?.history.find((e) => e.id === id) ?? null;
  }
  protected logOf(id: string): WorklogView | null {
    return this.worklogs.hasValue()
      ? (this.worklogs.value()!.items.find((w) => w.id === id) ?? null)
      : null;
  }
  protected readonly menuOpen = signal(false);

  protected readonly checklistProgress = computed(() => {
    const items = loaded(this.issue)?.checklistItems ?? [];
    const done = items.filter((i) => i.done).length;
    return { done, total: items.length, percent: items.length ? (done / items.length) * 100 : 0 };
  });
  // the items of the drop-down lists
  protected readonly typeItems = computed(() => typeOptions(ISSUE_TYPES, this.words().types));
  protected readonly priorityItems = priorityOptions(PRIORITIES);
  protected readonly statusItems = computed(() => statusOptions(loaded(this.issue)?.columns ?? []));
  protected readonly epicItems = computed(() =>
    epicOptions(loaded(this.issue)?.epics ?? [], this.words().noParent),
  );
  /** The colleagues; the assignee is kept even before the list came (or if he left the legal entity). */
  /** Who may take the issue; the assignee is kept even if they left the project. */
  protected readonly assigneeItems = computed(() => {
    const i = loaded(this.issue);
    const people = i?.assignees ?? [];
    const current = i?.assignee;
    const all = current && !people.some((p) => p.id === current.id) ? [current, ...people] : people;
    return personOptions(all, 'Не призначено');
  });

  /** Subtasks for a story, a task or a bug; the issues of an epic for an epic. */
  protected readonly childKind = computed(() => {
    const type = loaded(this.issue)?.type;
    return type === 'epic' ? 'epic' : type === 'subtask' ? null : 'subtask';
  });

  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  protected readonly loading = delayedBusy(
    computed(() => !this.issue.error() && !this.issue.value()),
  );

  constructor() {
    // a child issue created in the window «Створити підзадачу» from this page — the page shows it
    effect(() => {
      const child = this.issueCreate.childCreated();
      const i = untracked(() => loaded(this.issue));
      if (child && i && child.parentKey === i.key) void this.reload();
    });
    effect(() => {
      const i = loaded(this.issue);
      if (i) {
        this.workspace.current.set({
          key: i.project.key,
          name: i.project.name,
          color: i.project.color,
        });
      }
    });
  }

  protected errorText(error: unknown): string {
    return apiMessage(error, 'Не вдалося відкрити задачу');
  }

  private async save(changes: IssueChanges) {
    const current = loaded(this.issue);
    if (!current || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.issue.set(await this.api.updateIssue(current.key, changes));
    } catch (err) {
      this.error.set(apiMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  // ── header ───────────────────────────────────────────────────────────────

  protected startTitle(i: IssueView) {
    this.titleDraft.set(i.title);
    this.editingTitle.set(true);
    setTimeout(() => document.getElementById('title-input')?.focus());
  }

  protected async saveTitle() {
    const title = this.titleDraft().trim();
    this.editingTitle.set(false);
    if (title && title !== loaded(this.issue)?.title) await this.save({ title });
  }

  protected titleKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.saveTitle();
    }
    if (event.key === 'Escape') this.editingTitle.set(false);
  }

  protected async moveTo(columnId: string) {
    const i = loaded(this.issue);
    if (!i || columnId === i.columnId) return;
    this.error.set('');
    try {
      await this.api.moveIssue(i.key, columnId, 0);
      this.issue.set(await this.api.issue(i.key));
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося змінити статус'));
    }
  }

  protected async remove() {
    this.menuOpen.set(false);
    const i = loaded(this.issue);
    if (!i) return;
    const ok = await this.dialogs.confirm({
      title: `Видалити задачу ${i.key}?`,
      text: 'Разом із коментарями, чек-листом та історією змін. Цього не можна скасувати.',
      confirmLabel: 'Видалити задачу',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.removeIssue(i.key);
      this.toast.success(`Задачу ${i.key} видалено`);
      await this.router.navigate(['/p', i.project.key]);
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося видалити задачу'));
    }
  }

  // ── fields ───────────────────────────────────────────────────────────────

  protected setType(type: string) {
    void this.save({ type: type as IssueType });
  }

  protected setPriority(priority: string) {
    void this.save({ priority: priority as IssuePriority });
  }

  protected setAssignee(id: string) {
    void this.save({ assigneeId: id || null });
  }

  protected assignMe() {
    const me = this.session.user()?.id;
    if (me) void this.save({ assigneeId: me });
  }

  protected setEpic(key: string) {
    void this.save({ parentKey: key || null });
  }

  protected setPoints(points: number | null) {
    if (points !== loaded(this.issue)?.storyPoints) void this.save({ storyPoints: points });
  }

  protected setEstimate(minutes: number | null) {
    void this.save({ estimateMinutes: minutes });
  }

  /** The date field with the hour: «2026-12-05T18:00»; a text that is no date yet waits. */
  protected setStart(value: string) {
    const at = splitDateTime(value);
    if (at !== 'invalid') void this.save({ startDate: at.date, startTime: at.time });
  }

  protected setDue(value: string) {
    const at = splitDateTime(value);
    if (at !== 'invalid') void this.save({ dueDate: at.date, dueTime: at.time });
  }

  private async reload() {
    const i = loaded(this.issue);
    if (i) this.issue.set(await this.api.issue(i.key));
  }

  // ── time ─────────────────────────────────────────────────────────────────

  /** After «Записати час»: the figures of the issue and its log are the answer of the server. */
  protected logged(result: WorklogsView) {
    this.logOpen.set(false);
    this.worklogs.set(result);
    this.toast.success('Час записано');
    void this.reload();
  }

  protected async removeLog(w: WorklogView) {
    const i = loaded(this.issue);
    if (!i) return;
    const ok = await this.dialogs.confirm({
      title: 'Видалити запис часу?',
      text: `${formatDuration(w.minutes)} · ${w.issueKey}. Витрачений час задачі зменшиться.`,
      confirmLabel: 'Видалити запис',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      this.worklogs.set(await this.api.removeWorklog(i.key, w.id));
      await this.reload();
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося видалити запис'));
    }
  }

  protected async changeLog(w: WorklogView, minutes: number | null) {
    const i = loaded(this.issue);
    if (!i || !minutes || minutes === w.minutes) return;
    try {
      this.worklogs.set(await this.api.updateWorklog(i.key, w.id, { minutes }));
      await this.reload();
    } catch (err) {
      this.toast.error(apiMessage(err, 'Не вдалося змінити запис'));
    }
  }

  /** «Додати дочірню задачу»: the full window, the parent and the type set. */
  protected openChild(i: IssueView) {
    this.issueCreate.open({
      projectKey: i.project.key,
      parentKey: i.key,
      type: i.type === 'epic' ? 'story' : 'subtask',
    });
  }

  protected setCover(color: string | null) {
    void this.save({ cover: color });
  }

  protected addLabel(event: Event) {
    event.preventDefault();
    const i = loaded(this.issue);
    const label = this.labelDraft().trim().toLowerCase();
    if (!i || !label) return;
    this.labelDraft.set('');
    if (!i.labels.includes(label)) void this.save({ labels: [...i.labels, label] });
  }

  protected removeLabel(label: string) {
    const i = loaded(this.issue);
    if (i) void this.save({ labels: i.labels.filter((l) => l !== label) });
  }

  // ── description ──────────────────────────────────────────────────────────

  protected startDescription(i: IssueView) {
    this.descriptionDraft.set(i.description);
    this.editingDescription.set(true);
    setTimeout(() => document.getElementById('description-input')?.focus());
  }

  protected async saveDescription() {
    await this.save({ description: this.descriptionDraft() });
    if (!this.error()) this.editingDescription.set(false);
  }

  // ── checklist ────────────────────────────────────────────────────────────

  private async items(call: () => Promise<IssueView['checklistItems']>) {
    this.error.set('');
    try {
      const checklistItems = await call();
      this.issue.update((i) => (i ? { ...i, checklistItems } : i));
    } catch (err) {
      this.error.set(apiMessage(err));
    }
  }

  protected addItem(event: Event) {
    event.preventDefault();
    const i = loaded(this.issue);
    const text = this.itemDraft().trim();
    if (!i || !text) return;
    this.itemDraft.set('');
    void this.items(() => this.api.addItem(i.key, text));
  }

  protected toggleItem(id: string, done: boolean) {
    const i = loaded(this.issue);
    if (i) void this.items(() => this.api.updateItem(i.key, id, { done }));
  }

  protected removeItem(id: string) {
    const i = loaded(this.issue);
    if (i) void this.items(() => this.api.removeItem(i.key, id));
  }

  // ── subtasks / the issues of an epic ────────────────────────────────────

  protected async addChild(event: Event) {
    event.preventDefault();
    const i = loaded(this.issue);
    const title = this.childDraft().trim();
    if (!i || !title) return;
    this.error.set('');
    try {
      await this.api.createIssue(i.project.key, {
        title,
        type: this.childKind() === 'epic' ? 'task' : 'subtask',
        parentKey: i.key,
      });
      this.childDraft.set('');
      this.childInline.set(false);
      this.issue.set(await this.api.issue(i.key));
    } catch (err) {
      this.error.set(apiMessage(err));
    }
  }

  // ── comments ─────────────────────────────────────────────────────────────

  protected async addComment(event: Event) {
    event.preventDefault();
    const i = loaded(this.issue);
    const body = this.commentDraft().trim();
    if (!i || !body) return;
    this.error.set('');
    try {
      const comment = await this.api.addComment(i.key, body);
      this.commentDraft.set('');
      this.issue.update((x) =>
        x ? { ...x, commentList: [...x.commentList, comment], comments: x.comments + 1 } : x,
      );
    } catch (err) {
      this.error.set(apiMessage(err));
    }
  }

  protected startEdit(c: CommentView) {
    this.editingComment.set(c.id);
    this.commentEdit.set(c.body);
  }

  protected async saveComment(c: CommentView) {
    const i = loaded(this.issue);
    const body = this.commentEdit().trim();
    if (!i || !body) return;
    try {
      const saved = await this.api.editComment(i.key, c.id, body);
      this.editingComment.set(null);
      this.issue.update((x) =>
        x ? { ...x, commentList: x.commentList.map((y) => (y.id === c.id ? saved : y)) } : x,
      );
    } catch (err) {
      this.error.set(apiMessage(err));
    }
  }

  protected async removeComment(c: CommentView) {
    const i = loaded(this.issue);
    if (!i) return;
    const ok = await this.dialogs.confirm({
      title: 'Видалити коментар?',
      text: 'Його не можна буде відновити.',
      confirmLabel: 'Видалити коментар',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.removeComment(i.key, c.id);
      this.issue.update((x) =>
        x
          ? {
              ...x,
              commentList: x.commentList.filter((y) => y.id !== c.id),
              comments: x.comments - 1,
            }
          : x,
      );
    } catch (err) {
      this.error.set(apiMessage(err));
    }
  }
}
