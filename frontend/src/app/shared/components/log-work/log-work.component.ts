import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { UiButtonComponent, UiDateInputComponent, UiModalComponent } from '@mr/ui';
import type { IssueType, TimeFigures, WorklogsView } from '../../interfaces/project.interface';
import { ProjectsApiService } from '../../services/projects-api.service';
import { apiMessage } from '../../utils/projects.utils';
import { formatDuration, nowSlot, splitDateTime, timeBar, todayIso } from '../../utils/time.utils';
import { DurationInputComponent } from '../duration-input/duration-input.component';
import { TypeIconComponent } from '../type-icon/type-icon.component';

/**
 * «Записати час» (as in Jira): how long, when it started, what was left after it — counted (the estimate minus the
 * time logged) or set by hand — and, optionally, what was done. The bar shows the result before saving.
 */
@Component({
  selector: 'app-log-work',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiModalComponent,
    DurationInputComponent,
    UiDateInputComponent,
    TypeIconComponent,
    UiButtonComponent,
  ],
  template: `
    <ui-modal heading="Записати час" [open]="true" (closed)="closed.emit()">
      <div class="flex flex-col gap-4">
        <div class="flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5">
          <app-type-icon [type]="type()" [size]="20" />
          <span class="font-mono text-xs text-muted">{{ issueKey() }}</span>
          <span class="min-w-0 truncate text-sm font-medium">{{ title() }}</span>
        </div>
        <div>
          <div class="flex h-2.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
            <span class="bg-brand-600" [style.width.%]="bar().spent"></span>
            <span class="bg-danger" [style.width.%]="bar().over"></span>
            <span class="bg-brand-200" [style.width.%]="bar().left"></span>
          </div>
          <p class="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-muted">
            <span
              >Буде витрачено <b class="text-ink">{{ fmt(after().spent) }}</b> (зараз
              {{ fmt(figures().spent) }})</span
            >
            <span
              >залишиться
              <b class="text-ink">{{
                after().remaining === null ? '—' : fmt(after().remaining)
              }}</b>
              @if (figures().estimate !== null) {
                з оцінки {{ fmt(figures().estimate) }}
              }
            </span>
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="lw-spent">Витрачено <span class="text-danger">*</span></label>
            <app-duration-input
              inputId="lw-spent"
              [value]="spent()"
              (valueChange)="spent.set($event)"
            />
          </div>
          <div>
            <label class="label" for="lw-left">Залишилось</label>
            <app-duration-input
              inputId="lw-left"
              [hint]="false"
              [placeholder]="autoLeft() === null ? 'не оцінено' : 'саме: ' + fmt(autoLeft())"
              [value]="left()"
              (valueChange)="left.set($event)"
            />
            <p class="mt-1 text-xs text-muted">рахується саме — змініть, якщо роботи більше</p>
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="lw-start">Початок <span class="text-danger">*</span></label>
            <ui-date-input
              inputId="lw-start"
              [withTime]="true"
              [value]="start()"
              (valueChange)="start.set($event)"
            />
          </div>
          <div class="sm:col-span-2">
            <label class="label" for="lw-comment"
              >Що робили <span class="font-normal text-muted">— необов’язково</span></label
            >
            <textarea
              id="lw-comment"
              class="input min-h-18"
              maxlength="2000"
              placeholder="Коротко, наприклад: «узгодили кроки з бухгалтерією»"
              [value]="comment()"
              (input)="comment.set($any($event.target).value)"
            ></textarea>
          </div>
        </div>
        @if (error()) {
          <p class="rounded-xl bg-danger/5 px-3 py-2 text-sm text-danger" role="alert">
            {{ error() }}
          </p>
        }
      </div>
      <div modal-footer class="flex w-full items-center gap-2.5">
        <span class="flex-1 text-[13px] text-muted">Свій запис можна змінити впродовж 30 днів</span>
        <ui-button (click)="closed.emit()"> Скасувати </ui-button>
        <ui-button variant="primary" [busy]="saving()" [disabled]="saving()" (click)="save()">
          Записати
        </ui-button>
      </div>
    </ui-modal>
  `,
})
export class LogWorkComponent {
  private readonly api = inject(ProjectsApiService);

  readonly issueKey = input.required<string>();
  readonly title = input.required<string>();
  readonly type = input.required<IssueType>();
  /** The time of the issue itself. */
  readonly figures = input.required<TimeFigures>();
  readonly saved = output<WorklogsView>();
  readonly closed = output<void>();

  protected readonly fmt = formatDuration;
  protected readonly spent = signal<number | null>(null);
  protected readonly left = signal<number | null>(null);
  protected readonly start = signal(`${todayIso()}T${nowSlot()}`);
  protected readonly comment = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** What is left after this record when nothing is typed in «Залишилось». */
  protected readonly autoLeft = computed(() => {
    const f = this.figures();
    if (f.remaining === null) return null;
    return Math.max(0, f.remaining - (this.spent() ?? 0));
  });
  protected readonly after = computed(() => ({
    spent: this.figures().spent + (this.spent() ?? 0),
    remaining: this.left() ?? this.autoLeft(),
  }));
  protected readonly bar = computed(() =>
    timeBar(this.after().spent, this.after().remaining, this.figures().estimate),
  );

  protected async save() {
    const minutes = this.spent();
    const at = splitDateTime(this.start());
    if (!minutes) return this.error.set('Вкажіть, скільки часу витрачено: «2г 30хв», «1д», «45хв»');
    if (at === 'invalid' || !at.date) return this.error.set('Вкажіть дату й годину початку');
    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.api.addWorklog(this.issueKey(), {
        minutes,
        date: at.date,
        time: at.time ?? '09:00',
        comment: this.comment().trim() || undefined,
        remainingMinutes: this.left() ?? undefined,
      });
      this.saved.emit(result);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося записати час'));
    } finally {
      this.saving.set(false);
    }
  }
}
