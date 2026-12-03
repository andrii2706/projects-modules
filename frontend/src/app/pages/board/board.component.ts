import { NgTemplateOutlet } from '@angular/common';
import { dateTimeText, deadlineState } from '../../shared/utils/time.utils';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TypeIconComponent } from '../../shared/components/type-icon/type-icon.component';
import { ColumnMenuComponent } from './column-menu/column-menu.component';
import {
  CATEGORIES,
  CATEGORY_CHIPS,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  CATEGORY_SHORT,
  MAX_COLUMNS,
  PRIORITY_LABELS,
  PRIORITY_MARKS,
  QUICK_FILTERS,
} from '../../shared/constants/projects.constants';
import type {
  BoardColumnCards,
  BoardGroup,
  BoardLane,
  ColumnCategory,
  ColumnChanges,
  IssueCard,
  ProjectView,
  QuickFilter,
} from '../../shared/interfaces/project.interface';
import { IssueCreateService } from '../../shared/services/issue-create.service';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { SessionService } from '../../shared/services/session.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import {
  addCard,
  boardPeople,
  cardPasses,
  columnDropIndex,
  dropIndex,
  mergeColumns,
  moveCard,
  overLimit,
  boardGroupOf,
  boardLanes,
  hasSubtasks,
  subtaskProgress,
  laneCardsOf,
} from '../../shared/utils/board.utils';
import { statusOptions } from '../../shared/utils/options.utils';
import { placePopover } from '../../shared/utils/popover.utils';
import {
  apiMessage,
  dueState,
  plural,
  labelColor,
  shortDate,
  todayIso,
  initials,
} from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import {
  delayedBusy,
  UiAvatarComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiChipComponent,
  UiConfirmService,
  UiIconButtonComponent,
  UiModalComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { VocabularyService } from '../../shared/services/vocabulary.service';

/** Where a dragged card would land: the column and the card it goes before (null — the end). */
interface DropMarker {
  columnId: string;
  beforeKey: string | null;
}

/**
 * The board (the mock Board): columns = statuses, cards with labels, covers, checklists (Trello) and keys,
 * priorities, points, WIP limits, quick filters (Jira). A card is dragged with the mouse or moved with
 * Alt + arrows; the page shows the move at once and puts it back if the API refuses.
 */
@Component({
  selector: 'app-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiPageLoaderComponent,
    RouterLink,
    TypeIconComponent,
    UiAvatarComponent,
    ColumnMenuComponent,
    UiModalComponent,
    UiSelectComponent,
    NgTemplateOutlet,
    UiButtonComponent,
    UiButtonLinkDirective,
    UiChipComponent,
    UiIconButtonComponent,
  ],
  templateUrl: './board.component.html',
})
export class BoardComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly router = inject(Router);
  private readonly workspace = inject(WorkspaceService);
  private readonly session = inject(SessionService);
  private readonly issueCreate = inject(IssueCreateService);
  private readonly toasts = inject(UiToastService);
  private readonly dialogs = inject(UiConfirmService);

  /** The key of the project from the address. */
  readonly key = input.required<string>();
  /** ?person=… (from the dashboard) — the board shows the issues of this person. */
  readonly person = input<string | undefined>(undefined);

  private readonly vocabulary = inject(VocabularyService);
  /** The words of the company (IT — Jira; an audit firm — «Робота», «Зауваження»…). */
  protected readonly words = this.vocabulary.words;
  protected readonly projectTypes = computed(() => this.words().projectTypes);
  protected readonly priorityMarks: Record<string, string> = PRIORITY_MARKS;
  protected readonly priorityLabels: Record<string, string> = PRIORITY_LABELS;
  /** «Помилки» of IT is «Зауваження» of an audit firm, «Ризики» of a law firm. */
  protected readonly quickFilters = computed(() =>
    QUICK_FILTERS.map((f) => (f.id === 'bugs' ? { ...f, label: this.words().typesPlural.bug } : f)),
  );
  protected readonly categories = CATEGORIES;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly categoryShort = CATEGORY_SHORT;
  protected readonly maxColumns = MAX_COLUMNS;
  protected readonly labelColor = labelColor;
  protected readonly shortDate = shortDate;
  protected readonly dueState = dueState;
  protected readonly subtaskProgress = subtaskProgress;
  protected readonly overLimit = overLimit;
  protected readonly today = todayIso();

  protected readonly board = resource({
    params: () => ({ key: this.key() }),
    loader: ({ params }) => this.api.board(params.key),
  });
  /** The columns as the page shows them now (a move is shown before the API answers). */
  protected readonly columns = linkedSignal<BoardColumnCards[]>(
    () => loaded(this.board)?.columns ?? [],
  );
  protected readonly project = computed(() => loaded(this.board)?.project ?? null);
  /** Creates and moves cards: not an archive, not a viewer of the project. */
  protected readonly editable = computed(
    () => !!this.project() && !this.project()!.archived && this.project()!.canEdit,
  );
  /** Changes the columns on the board: the lead or a manager, in an open project. */
  protected readonly manage = computed(() => this.editable() && !!this.project()?.canManage);

  protected readonly chips = CATEGORY_CHIPS;
  protected readonly dateTimeText = dateTimeText;
  protected readonly deadline = computed(() =>
    deadlineState(this.project()?.deadlineDate ?? null, this.today),
  );
  /**
   * «Групувати»: none — the columns as they are; stories — a lane of each story with its subtasks (Jira). The choice
   * is kept per project; without one the board is grouped as soon as it has subtasks.
   */
  private readonly subtasks = computed(() => hasSubtasks(this.columns()));
  protected readonly group = linkedSignal<BoardGroup>(() => {
    const key = this.project()?.key;
    const subtasks = this.subtasks();
    let saved: string | null = null;
    try {
      saved = key ? localStorage.getItem(`mr.projects.group.${key}`) : null;
    } catch {
      // storage blocked — the default
    }
    return boardGroupOf(saved, subtasks);
  });
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  /** The lanes: the stories (tasks, bugs) with subtasks on the board, then «Інші задачі». */
  protected readonly lanes = computed(() =>
    boardLanes(this.columns().map((c) => ({ ...c, cards: this.visible(c) }))),
  );
  protected readonly search = signal('');
  protected readonly filters = signal<ReadonlySet<QuickFilter>>(new Set());
  protected readonly people = signal<ReadonlySet<string>>(new Set());
  protected readonly avatars = computed(() =>
    boardPeople(this.columns(), loaded(this.board)?.people ?? []).slice(0, 7),
  );
  protected readonly filtering = computed(
    () => !!this.search().trim() || this.filters().size > 0 || this.people().size > 0,
  );

  protected readonly error = signal('');
  protected readonly dragKey = signal<string | null>(null);
  protected readonly marker = signal<DropMarker | null>(null);
  /** The form «Нова колонка» at the end of the board. */
  protected readonly addingColumn = signal(false);
  protected readonly newColumn = signal('');
  protected readonly newCategory = signal<ColumnCategory>('progress');
  /** A column being dragged by its heading, and where it would go. */
  protected readonly columnDrag = signal<string | null>(null);
  protected readonly columnTarget = signal<{ id: string; before: boolean } | null>(null);
  /** «Видалити колонку» with issues: where they go. */
  protected readonly removing = signal<BoardColumnCards | null>(null);
  protected readonly moveTo = signal('');
  protected readonly moveItems = computed(() => {
    const gone = this.removing();
    return statusOptions(this.columns().filter((c) => c.id !== gone?.id));
  });
  protected readonly removingText = computed(() => {
    const gone = this.removing();
    const n = gone ? gone.cards.length + gone.hidden : 0;
    return n === 1
      ? 'У колонці 1 задача — вона не зникне, а перейде в іншу колонку.'
      : `У колонці ${plural(n, ['задача', 'задачі', 'задач'])} — вони не зникнуть, а перейдуть в іншу колонку.`;
  });
  protected readonly busy = signal(false);

  /** the initials a person sees on an avatar — the start of its accessible name (WCAG 2.5.3) */
  protected readonly initialsOf = initials;
  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  protected readonly loading = delayedBusy(computed(() => !this.board.error() && !this.project()));

  constructor() {
    effect(() => {
      const p = this.project();
      if (p) this.workspace.current.set({ key: p.key, name: p.name, color: p.color });
    });
    effect(() => {
      const person = this.person();
      if (person) untracked(() => this.people.set(new Set([person])));
    });
    // an issue created in the window «Створити задачу» — its card in its column
    effect(() => {
      const made = this.issueCreate.created();
      if (made && made.projectKey === untracked(() => this.project()?.key)) {
        untracked(() => this.columns.update((cols) => addCard(cols, made.card, made.top)));
      }
    });
  }

  protected readonly categoryColor = (c: ColumnCategory) => CATEGORY_COLORS[c];

  protected placeColumns(event: Event, panel: HTMLElement, trigger: HTMLElement) {
    if ((event as ToggleEvent).newState === 'open') placePopover(panel, trigger, 300);
  }

  protected create(columnId: string | null = null, top = false) {
    const p = this.project();
    if (p) this.issueCreate.open({ projectKey: p.key, columnId, top });
  }

  protected visible(column: BoardColumnCards): IssueCard[] {
    const q = this.search().trim().toLowerCase();
    const me = this.session.user()?.id ?? null;
    return column.cards.filter(
      (c) =>
        (!q || c.title.toLowerCase().includes(q) || c.key.toLowerCase() === q) &&
        cardPasses(c, this.filters(), this.people(), me, this.today),
    );
  }

  protected setGroup(group: BoardGroup) {
    this.group.set(group);
    const key = this.project()?.key;
    try {
      if (key) localStorage.setItem(`mr.projects.group.${key}`, group);
    } catch {
      // storage blocked — the choice lasts for this page
    }
  }

  protected toggleLane(key: string) {
    const next = new Set(this.collapsed());
    if (!next.delete(key)) next.add(key);
    this.collapsed.set(next);
  }

  /** The cards of a lane in a column: the subtasks of the story; «Інші задачі» (key '') — the rest. */
  protected laneCards(key: string, column: BoardColumnCards): IssueCard[] {
    return laneCardsOf(this.lanes(), key, this.visible(column));
  }

  protected toggleFilter(id: QuickFilter) {
    const next = new Set(this.filters());
    if (!next.delete(id)) next.add(id);
    this.filters.set(next);
  }

  protected togglePerson(id: string) {
    const next = new Set(this.people());
    if (!next.delete(id)) next.add(id);
    this.people.set(next);
  }

  protected clearFilters() {
    this.search.set('');
    this.filters.set(new Set());
    this.people.set(new Set());
  }

  protected async toggleStar() {
    const p = this.project();
    if (!p) return;
    const on = !p.starred;
    this.board.update((b) => (b ? { ...b, project: { ...b.project, starred: on } } : b));
    this.workspace.starred(p.key, on);
    try {
      await this.api.star(p.key, on);
    } catch (err) {
      this.error.set(apiMessage(err));
      this.board.update((b) => (b ? { ...b, project: { ...b.project, starred: !on } } : b));
      this.workspace.starred(p.key, !on);
    }
  }

  /** The first «Готово» column — where «Завершити» moves a story whose subtasks are all done. */
  protected readonly doneColumn = computed(
    () => this.columns().find((c) => c.category === 'done') ?? null,
  );

  /** Jira: all the subtasks are done — the story itself can be finished in one click. */
  protected canFinish(lane: BoardLane): boolean {
    return (
      this.editable() &&
      !!lane.parent &&
      lane.parent.category !== 'done' &&
      lane.count > 0 &&
      lane.done === lane.count &&
      !!this.doneColumn()
    );
  }

  protected finishParent(lane: BoardLane) {
    const column = this.doneColumn();
    if (lane.parent && column) void this.move(lane.parent.key, column.id, 0);
  }

  // ── moving cards ─────────────────────────────────────────────────────────

  private async move(key: string, columnId: string, index: number) {
    const before = this.columns();
    this.columns.set(moveCard(before, key, columnId, index));
    this.error.set('');
    try {
      const card = await this.api.moveIssue(key, columnId, index);
      // the answer has the new rank (and the same place)
      this.columns.update((cols) =>
        cols.map((c) => ({ ...c, cards: c.cards.map((x) => (x.key === key ? card : x)) })),
      );
    } catch (err) {
      this.columns.set(before);
      this.error.set(apiMessage(err, 'Не вдалося перемістити картку'));
    }
  }

  protected dragStart(event: DragEvent, card: IssueCard) {
    if (!this.editable()) return event.preventDefault();
    event.dataTransfer?.setData('text/plain', card.key);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    // after the browser took the picture of the card
    setTimeout(() => this.dragKey.set(card.key));
  }

  protected dragEnd() {
    this.dragKey.set(null);
    this.marker.set(null);
  }

  protected dragOver(event: DragEvent, column: BoardColumnCards) {
    if (!this.dragKey()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const list = event.currentTarget as HTMLElement;
    const cards = [...list.querySelectorAll<HTMLElement>('[data-key]')].filter(
      (el) => el.dataset['key'] !== this.dragKey(),
    );
    const before = cards.find((el) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2 > event.clientY;
    });
    const beforeKey = before?.dataset['key'] ?? null;
    const m = this.marker();
    if (m?.columnId !== column.id || m.beforeKey !== beforeKey) {
      this.marker.set({ columnId: column.id, beforeKey });
    }
  }

  protected dragLeave(event: DragEvent, column: BoardColumnCards) {
    const list = event.currentTarget as HTMLElement;
    if (
      !list.contains(event.relatedTarget as Node | null) &&
      this.marker()?.columnId === column.id
    ) {
      this.marker.set(null);
    }
  }

  protected drop(event: DragEvent, column: BoardColumnCards) {
    event.preventDefault();
    const key = this.dragKey();
    const m = this.marker();
    this.dragEnd();
    if (!key) return;
    const shown = this.visible(column).filter((c) => c.key !== key);
    const index = dropIndex(column, key, m?.beforeKey ?? null, shown.at(-1)?.key ?? null);
    const from = this.columns().find((c) => c.cards.some((x) => x.key === key));
    // dropped where it already was — nothing to do
    if (from?.id === column.id && from.cards.findIndex((x) => x.key === key) === index) return;
    void this.move(key, column.id, index);
  }

  /** Alt + ← → — the next column; Alt + ↑ ↓ — a place up or down in the column. */
  protected keyMove(event: KeyboardEvent, card: IssueCard) {
    if (!event.altKey || !this.editable()) return;
    const cols = this.columns();
    const ci = cols.findIndex((c) => c.id === card.columnId);
    const column = cols[ci];
    if (!column) return;
    const index = column.cards.findIndex((c) => c.key === card.key);
    let target: { columnId: string; index: number } | null = null;
    if (event.key === 'ArrowRight' && ci < cols.length - 1) {
      target = { columnId: cols[ci + 1]!.id, index: 0 };
    } else if (event.key === 'ArrowLeft' && ci > 0) {
      target = { columnId: cols[ci - 1]!.id, index: 0 };
    } else if (event.key === 'ArrowUp' && index > 0) {
      target = { columnId: column.id, index: index - 1 };
    } else if (event.key === 'ArrowDown' && index < column.cards.length - 1) {
      target = { columnId: column.id, index: index + 1 };
    }
    if (!target) return;
    event.preventDefault();
    void this.move(card.key, target.columnId, target.index).then(() =>
      // the focus stays on the moved card
      setTimeout(() =>
        document.querySelector<HTMLElement>(`[data-key="${CSS.escape(card.key)}"]`)?.focus(),
      ),
    );
  }

  // ── columns ──────────────────────────────────────────────────────────────

  /** The answer of the API about the columns — the board takes the new columns, the cards stay. */
  private apply(view: ProjectView) {
    this.board.update((b) =>
      b ? { ...b, project: view, columns: mergeColumns(b.columns, view.columns) } : b,
    );
  }

  private async columnsCall(call: () => Promise<ProjectView>, done?: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      this.apply(await call());
      if (done) this.toasts.success(done);
      return true;
    } catch (err) {
      this.toasts.error(apiMessage(err, 'Не вдалося змінити колонки'));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected changeColumn(column: BoardColumnCards, changes: ColumnChanges) {
    const p = this.project();
    if (p) void this.columnsCall(() => this.api.updateColumn(p.key, column.id, changes));
  }

  protected async addColumn(event: Event) {
    event.preventDefault();
    const p = this.project();
    const name = this.newColumn().trim();
    if (!p || !name) return;
    const ok = await this.columnsCall(
      () => this.api.addColumn(p.key, { name, category: this.newCategory() }),
      `Колонку «${name}» додано`,
    );
    if (ok) {
      this.newColumn.set('');
      this.addingColumn.set(false);
    }
  }

  protected openAddColumn() {
    this.addingColumn.set(true);
    setTimeout(() => document.getElementById('new-column-name')?.focus());
  }

  /** An empty column — after a confirmation; one with issues — the window that asks where they go. */
  protected async removeColumn(column: BoardColumnCards) {
    const p = this.project();
    if (!p) return;
    if (column.cards.length || column.hidden) {
      this.moveTo.set(this.columns().find((c) => c.id !== column.id)?.id ?? '');
      this.removing.set(column);
      return;
    }
    const ok = await this.dialogs.confirm({
      title: `Видалити колонку «${column.name}»?`,
      text: 'Колонка порожня — вона просто зникне з дошки.',
      confirmLabel: 'Видалити колонку',
      tone: 'danger',
      icon: 'trash',
    });
    if (ok) {
      void this.columnsCall(
        () => this.api.removeColumn(p.key, column.id),
        `Колонку «${column.name}» видалено`,
      );
    }
  }

  protected async confirmRemove() {
    const p = this.project();
    const column = this.removing();
    const target = this.columns().find((c) => c.id === this.moveTo());
    if (!p || !column || !target || this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.removeColumn(p.key, column.id, target.id);
      this.removing.set(null);
      // the cards changed their column — the board as the server has it
      this.board.reload();
      this.toasts.success(`Колонку «${column.name}» видалено, задачі — у «${target.name}»`);
    } catch (err) {
      this.toasts.error(apiMessage(err, 'Не вдалося видалити колонку'));
    } finally {
      this.busy.set(false);
    }
  }

  protected columnDragStart(event: DragEvent, column: BoardColumnCards) {
    if (!this.manage()) return event.preventDefault();
    event.dataTransfer?.setData('application/x-board-column', column.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    setTimeout(() => this.columnDrag.set(column.id));
  }

  protected columnDragOver(event: DragEvent, column: BoardColumnCards) {
    const dragged = this.columnDrag();
    if (!dragged) return;
    event.preventDefault();
    if (dragged === column.id) return this.columnTarget.set(null);
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const before = event.clientX < r.left + r.width / 2;
    const t = this.columnTarget();
    if (t?.id !== column.id || t.before !== before)
      this.columnTarget.set({ id: column.id, before });
  }

  protected columnDrop(event: DragEvent, column: BoardColumnCards) {
    const dragged = this.columnDrag();
    if (!dragged) return;
    event.preventDefault();
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ids = this.columns().map((c) => c.id);
    const position = columnDropIndex(ids, dragged, column.id, event.clientX, r);
    this.columnDragEnd();
    const moving = this.columns().find((c) => c.id === dragged);
    if (moving && position !== ids.indexOf(dragged)) this.changeColumn(moving, { position });
  }

  protected columnDragEnd() {
    this.columnDrag.set(null);
    this.columnTarget.set(null);
  }

  protected errorText(error: unknown): string {
    return apiMessage(error, 'Не вдалося завантажити дошку');
  }

  protected open(card: IssueCard) {
    void this.router.navigate(['/i', card.key]);
  }
}
