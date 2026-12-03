import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import {
  UiAvatarComponent,
  UiButtonComponent,
  UiChipComponent,
  UiDateInputComponent,
  UiModalComponent,
  UiSelectComponent,
  UiToastService,
} from '@mr/ui';
import { ProjectsApiService } from '../../services/projects-api.service';
import { WorkspaceService } from '../../services/workspace.service';
import { fileNameOf, saveBlob } from '../../utils/file.utils';
import { apiMessage } from '../../utils/projects.utils';
import { reportPeriod } from '../../utils/report.utils';
import type { SelectOption } from '@mr/ui';

/**
 * «PDF: дашборд працівників»: the period, the people (himself and the people of the projects he leads), the
 * projects. One file, a page per person; generated on the server.
 */
@Component({
  selector: 'app-people-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiModalComponent,
    UiDateInputComponent,
    UiAvatarComponent,
    UiSelectComponent,
    UiButtonComponent,
    UiChipComponent,
  ],
  template: `
    <ui-modal heading="PDF: дашборд працівників" [open]="true" (closed)="closed.emit()">
      <div class="flex flex-col gap-4">
        <fieldset>
          <legend class="label">Період <span class="text-danger">*</span></legend>
          <div class="grid gap-2.5 sm:grid-cols-2">
            <ui-date-input
              ariaLabel="Початок періоду"
              [value]="from()"
              (valueChange)="from.set($event)"
            />
            <ui-date-input
              ariaLabel="Кінець періоду"
              align="right"
              [value]="to()"
              (valueChange)="to.set($event)"
            />
          </div>
          <div class="mt-2 flex flex-wrap gap-1.5">
            @for (q of quick; track q.id) {
              <ui-chip [pressed]="null" size="sm" (click)="setPeriod(q.id)">
                {{ q.label }}
              </ui-chip>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend class="label">Працівники <span class="text-danger">*</span></legend>
          <div
            class="max-h-60 overflow-y-auto rounded-[10px] border border-[var(--ui-field-border)] px-3 py-2"
          >
            @if (people.isLoading()) {
              <p class="text-sm text-muted">Завантажуємо…</p>
            } @else {
              <label class="flex cursor-pointer items-center gap-2 py-1 text-sm font-semibold">
                <input
                  type="checkbox"
                  class="checkbox"
                  [checked]="allChosen()"
                  (change)="toggleAll($any($event.target).checked)"
                />
                Усі ({{ list().length }})
              </label>
              @for (p of list(); track p.id) {
                <label class="flex cursor-pointer items-center gap-2 py-1 pl-6 text-sm">
                  <input
                    type="checkbox"
                    class="checkbox"
                    [checked]="chosen().has(p.id)"
                    (change)="toggle(p.id, $any($event.target).checked)"
                  />
                  <ui-avatar [name]="p.fullName" [size]="20" />
                  {{ p.fullName }}
                </label>
              }
            }
          </div>
        </fieldset>
        <div>
          <label class="label" for="pr-project">Проєкти</label>
          <ui-select
            inputId="pr-project"
            title="Проєкти"
            [options]="projectItems()"
            [value]="project()"
            (picked)="project.set($event)"
          />
        </div>
        <p class="text-[13px] text-muted">
          Один PDF, сторінка на людину: показники, години по тижнях проти норми, задачі, час за
          проєктами. Без описів задач і коментарів.
        </p>
        @if (error()) {
          <p class="rounded-xl bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">
            {{ error() }}
          </p>
        }
      </div>
      <div modal-footer class="flex w-full justify-end gap-2.5">
        <ui-button (click)="closed.emit()"> Скасувати </ui-button>
        <ui-button
          variant="primary"
          [busy]="busy()"
          [disabled]="busy() || !chosen().size"
          (click)="download()"
        >
          Завантажити PDF
        </ui-button>
      </div>
    </ui-modal>
  `,
})
export class PeopleReportComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly toast = inject(UiToastService);
  private readonly workspace = inject(WorkspaceService);

  /** Chosen at the start (a row of «Завантаження»); none — everyone. */
  readonly preset = input<string[]>([]);
  readonly closed = output<void>();

  protected readonly quick = [
    { id: 'month' as const, label: 'Цей місяць' },
    { id: 'last' as const, label: 'Минулий місяць' },
    { id: 'quarter' as const, label: 'Квартал' },
  ];
  protected readonly from = signal(reportPeriod('month').from);
  protected readonly to = signal(reportPeriod('month').to);
  protected readonly project = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly people = resource({ loader: () => this.api.reportPeople() });
  protected readonly list = computed(() => (this.people.hasValue() ? this.people.value()! : []));
  protected readonly chosen = linkedSignal<ReadonlySet<string>>(() => {
    const preset = this.preset();
    return new Set(preset.length ? preset : this.list().map((p) => p.id));
  });
  protected readonly allChosen = computed(
    () => this.list().length > 0 && this.chosen().size === this.list().length,
  );
  protected readonly projectItems = computed<SelectOption[]>(() => [
    { value: '', label: 'Усі мої проєкти' },
    ...this.workspace
      .projects()
      .filter((p) => !p.archived)
      .map((p) => ({ value: p.key, label: p.name, hint: p.key, dot: p.color })),
  ]);

  protected setPeriod(kind: 'month' | 'last' | 'quarter') {
    const p = reportPeriod(kind);
    this.from.set(p.from);
    this.to.set(p.to);
  }

  protected toggle(id: string, on: boolean) {
    const next = new Set(this.chosen());
    if (on) next.add(id);
    else next.delete(id);
    this.chosen.set(next);
  }

  protected toggleAll(on: boolean) {
    this.chosen.set(new Set(on ? this.list().map((p) => p.id) : []));
  }

  protected async download() {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!iso.test(this.from()) || !iso.test(this.to()))
      return this.error.set('Вкажіть період — ДД.ММ.РРРР');
    if (this.to() < this.from()) return this.error.set('Кінець періоду раніше за початок');
    this.busy.set(true);
    this.error.set('');
    try {
      const { blob, disposition } = await this.api.peopleReport({
        from: this.from(),
        to: this.to(),
        people: [...this.chosen()],
        projects: this.project() ? [this.project()] : undefined,
      });
      saveBlob(
        blob,
        fileNameOf(disposition, `Дашборд-працівників-${this.from()}-${this.to()}.pdf`),
      );
      this.toast.success('PDF завантажено');
      this.closed.emit();
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося сформувати PDF'));
    } finally {
      this.busy.set(false);
    }
  }
}
