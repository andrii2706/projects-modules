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
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  delayedBusy,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiChipComponent,
  UiConfirmService,
  UiDateInputComponent,
  UiIconButtonComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import {
  deadlineState,
  joinDateTime,
  splitDateTime,
  todayIso,
} from '../../shared/utils/time.utils';
import { ProjectAccessComponent } from './project-access/project-access.component';
import { categoryOptions, personOptions } from '../../shared/utils/options.utils';
import { CATEGORIES, CATEGORY_LABELS, PALETTE } from '../../shared/constants/projects.constants';
import type {
  BoardColumnView,
  ColumnCategory,
  ColumnChanges,
  ProjectView,
} from '../../shared/interfaces/project.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { WorkspaceService } from '../../shared/services/workspace.service';
import { apiMessage, fieldErrorsOf } from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import { VocabularyService } from '../../shared/services/vocabulary.service';

/**
 * «Налаштування проєкту» (the mock Settings, stage 1): the name, the description, the colour, the lead and the
 * archive; the columns of the board — names, meaning, WIP limits, order. The lead or a manager changes them.
 */
@Component({
  selector: 'app-project-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiDateInputComponent,
    UiPageLoaderComponent,
    RouterLink,
    UiSelectComponent,
    ProjectAccessComponent,
    UiButtonComponent,
    UiButtonLinkDirective,
    UiChipComponent,
    UiIconButtonComponent,
  ],
  templateUrl: './project-settings.component.html',
})
export class ProjectSettingsComponent {
  private readonly toast = inject(UiToastService);
  private readonly dialogs = inject(UiConfirmService);
  private readonly api = inject(ProjectsApiService);
  private readonly workspace = inject(WorkspaceService);

  readonly key = input.required<string>();

  protected readonly palette = PALETTE;
  protected readonly categories = CATEGORIES;
  protected readonly categoryLabels = CATEGORY_LABELS;
  private readonly vocabulary = inject(VocabularyService);
  protected readonly words = this.vocabulary.words;
  protected readonly typeLabels = computed(() => this.words().projectTypes);

  protected readonly project = resource({
    params: () => ({ key: this.key() }),
    loader: ({ params }) => this.api.project(params.key),
  });
  /** The colleagues of the company of the project (the main administrator — of that company too). */
  protected readonly people = resource({
    params: () => ({ key: this.key() }),
    loader: ({ params }) => this.api.people(params.key),
  });

  protected readonly name = linkedSignal(() => loaded(this.project)?.name ?? '');
  protected readonly description = linkedSignal(() => loaded(this.project)?.description ?? '');
  protected readonly color = linkedSignal(() => loaded(this.project)?.color ?? PALETTE[0]!);
  protected readonly leadId = linkedSignal(() => loaded(this.project)?.lead?.id ?? '');
  /** «Терміни проєкту»: the start and the deadline with the hour, the reminders. */
  protected readonly start = linkedSignal(() => {
    const p = loaded(this.project);
    return p ? joinDateTime(p.startDate, p.startTime) : '';
  });
  protected readonly deadline = linkedSignal(() => {
    const p = loaded(this.project);
    return p ? joinDateTime(p.deadlineDate, p.deadlineTime) : '';
  });
  protected readonly remindDays = linkedSignal(() => loaded(this.project)?.remindDays ?? [7, 1]);
  protected readonly remindOptions = [30, 14, 7, 3, 1, 0];
  protected readonly deadlineInfo = computed(() => {
    const at = splitDateTime(this.deadline());
    return at === 'invalid' ? null : deadlineState(at.date, todayIso());
  });
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly error = signal('');
  protected readonly saving = signal(false);

  protected readonly newColumn = signal('');
  protected readonly newCategory = signal<ColumnCategory>('progress');
  protected readonly categoryItems = categoryOptions(CATEGORIES);
  protected readonly leadItems = computed(() =>
    personOptions(this.people.hasValue() ? this.people.value() : [], 'Не вказано'),
  );

  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  protected readonly loading = delayedBusy(
    computed(() => !this.project.error() && !this.project.value()),
  );

  constructor() {
    effect(() => {
      const p = loaded(this.project);
      if (p) this.workspace.current.set({ key: p.key, name: p.name, color: p.color });
    });
  }

  protected errorText(error: unknown): string {
    return apiMessage(error, 'Не вдалося відкрити налаштування');
  }

  private async run(call: () => Promise<ProjectView>, done = '') {
    this.saving.set(true);
    this.error.set('');
    this.errors.set({});
    try {
      this.project.set(await call());
      if (done) this.toast.success(done);
      await this.workspace.load(true);
    } catch (err) {
      this.errors.set(fieldErrorsOf(err));
      this.error.set(apiMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected saveGeneral(event: Event) {
    event.preventDefault();
    const p = loaded(this.project);
    if (!p) return;
    void this.run(
      () =>
        this.api.updateProject(p.key, {
          name: this.name().trim(),
          description: this.description().trim() || null,
          color: this.color(),
          leadId: this.leadId() || null,
        }),
      'Налаштування проєкту збережено',
    );
  }

  protected toggleRemind(days: number) {
    this.remindDays.update((list) =>
      list.includes(days) ? list.filter((d) => d !== days) : [...list, days],
    );
  }

  protected saveDates(event: Event) {
    event.preventDefault();
    const p = loaded(this.project);
    const start = splitDateTime(this.start());
    const deadline = splitDateTime(this.deadline());
    if (!p) return;
    if (start === 'invalid' || deadline === 'invalid') {
      this.error.set('Некоректна дата — ДД.ММ.РРРР ГГ:ХХ');
      return;
    }
    void this.run(
      () =>
        this.api.updateProject(p.key, {
          startDate: start.date,
          startTime: start.time,
          deadlineDate: deadline.date,
          deadlineTime: deadline.time,
          remindDays: this.remindDays(),
        }),
      'Терміни проєкту збережено',
    );
  }

  protected async archive(on: boolean) {
    const p = loaded(this.project);
    if (!p) return;
    if (on) {
      const ok = await this.dialogs.confirm({
        title: `Перенести «${p.name}» в архів?`,
        text: 'Дані лишаться, дошка стане лише для перегляду. Повернути з архіву можна будь-коли.',
        confirmLabel: 'Перенести в архів',
        tone: 'warning',
      });
      if (!ok) return;
    }
    void this.run(
      () => this.api.updateProject(p.key, { archived: on }),
      on ? 'Проєкт перенесено в архів' : 'Проєкт повернуто з архіву',
    );
  }

  protected updateColumn(column: BoardColumnView, changes: ColumnChanges) {
    const p = loaded(this.project);
    if (p) void this.run(() => this.api.updateColumn(p.key, column.id, changes));
  }

  protected rename(column: BoardColumnView, value: string) {
    const name = value.trim();
    if (name && name !== column.name) this.updateColumn(column, { name });
  }

  protected setLimit(column: BoardColumnView, value: string) {
    const wipLimit = value.trim() === '' ? null : Number(value);
    if (wipLimit === null || (Number.isInteger(wipLimit) && wipLimit > 0)) {
      if (wipLimit !== column.wipLimit) this.updateColumn(column, { wipLimit });
    }
  }

  protected async removeColumn(column: BoardColumnView) {
    const p = loaded(this.project);
    if (!p) return;
    const ok = await this.dialogs.confirm({
      title: `Видалити колонку «${column.name}»?`,
      text: 'Колонка зникне з дошки. Колонку з задачами видаляйте на дошці — там можна обрати, куди перенести задачі.',
      confirmLabel: 'Видалити колонку',
      tone: 'danger',
    });
    if (ok)
      void this.run(
        () => this.api.removeColumn(p.key, column.id),
        `Колонку «${column.name}» видалено`,
      );
  }

  protected addColumn(event: Event) {
    event.preventDefault();
    const p = loaded(this.project);
    const name = this.newColumn().trim();
    if (!p || !name) return;
    void this.run(async () => {
      const view = await this.api.addColumn(p.key, { name, category: this.newCategory() });
      this.newColumn.set('');
      return view;
    });
  }
}
