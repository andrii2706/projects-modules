import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { CATEGORIES, CATEGORY_SHORT } from '../../../shared/constants/projects.constants';
import type {
  BoardColumnView,
  ColumnCategory,
  ColumnChanges,
} from '../../../shared/interfaces/project.interface';
import { placePopover } from '../../../shared/utils/popover.utils';
import { UiButtonComponent, UiIconButtonComponent } from '@mr/ui';

let seq = 0;

/**
 * «⋯» in the heading of a column (for the lead): the name, what the column means, the limit of issues in work,
 * the place on the board and the removal. Every change goes at once; the menu closes by Esc or a click outside.
 */
@Component({
  selector: 'app-column-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiButtonComponent, UiIconButtonComponent],
  template: `
    <button
      #trigger
      type="button"
      class="icon-btn size-7"
      [attr.popovertarget]="menuId"
      [attr.aria-label]="'Дії з колонкою «' + column().name + '»'"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="19" cy="12" r="1.8" />
      </svg>
    </button>
    <div
      #panel
      popover="auto"
      class="app-popover"
      [id]="menuId"
      role="dialog"
      [attr.aria-label]="'Колонка «' + column().name + '»'"
      (beforetoggle)="placed($event)"
    >
      <div
        class="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-3.5 text-sm shadow-[0_16px_40px_rgba(27,31,23,0.18)]"
      >
        <div>
          <label class="mb-1 block text-xs font-medium text-muted" [attr.for]="menuId + '-name'"
            >Назва</label
          >
          <input
            class="input h-9"
            maxlength="60"
            [id]="menuId + '-name'"
            [value]="name()"
            (input)="name.set($any($event.target).value)"
            (keydown.enter)="saveName()"
            (blur)="saveName()"
          />
        </div>
        <div>
          <p class="mb-1 text-xs font-medium text-muted" [id]="menuId + '-cat'">Що означає</p>
          <div
            class="segmented flex w-full flex-nowrap"
            role="radiogroup"
            [attr.aria-labelledby]="menuId + '-cat'"
          >
            @for (c of categories; track c) {
              <button
                type="button"
                role="radio"
                class="segmented-item flex-1 justify-center px-1 text-[13px]"
                [attr.aria-checked]="c === column().category"
                (click)="setCategory(c)"
              >
                {{ categoryLabels[c] }}
              </button>
            }
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span class="flex-1" [id]="menuId + '-wip'">Ліміт задач у роботі</span>
          <div
            class="flex items-center overflow-hidden rounded-lg border border-line-strong"
            role="group"
            [attr.aria-labelledby]="menuId + '-wip'"
          >
            <ui-icon-button
              type="button"
              label="Менше"
              [disabled]="column().wipLimit === null"
              (click)="stepLimit(-1)"
              buttonClass="rounded-none"
            >
              −
            </ui-icon-button>
            <b class="w-9 text-center tabular-nums" aria-live="polite">{{
              column().wipLimit ?? '—'
            }}</b>
            <ui-icon-button
              type="button"
              label="Більше"
              (click)="stepLimit(1)"
              buttonClass="rounded-none"
            >
              +
            </ui-icon-button>
          </div>
        </div>
        <div class="flex gap-1.5">
          <ui-button
            class="flex-1"
            size="sm"
            [disabled]="index() === 0"
            (click)="changed.emit({ position: index() - 1 })"
          >
            ← Ліворуч
          </ui-button>
          <ui-button
            class="flex-1"
            size="sm"
            [disabled]="index() === total() - 1"
            (click)="changed.emit({ position: index() + 1 })"
          >
            Праворуч →
          </ui-button>
        </div>
        <ui-button
          variant="danger"
          size="sm"
          [disabled]="total() <= 1"
          (click)="hide(); removed.emit()"
        >
          Видалити колонку…
        </ui-button>
      </div>
    </div>
  `,
})
export class ColumnMenuComponent {
  readonly column = input.required<BoardColumnView>();
  readonly index = input.required<number>();
  readonly total = input.required<number>();
  readonly changed = output<ColumnChanges>();
  readonly removed = output<void>();

  protected readonly menuId = `column-menu-${++seq}`;
  protected readonly categories = CATEGORIES;
  protected readonly categoryLabels = CATEGORY_SHORT;
  protected readonly name = linkedSignal(() => this.column().name);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected placed(event: Event) {
    if ((event as ToggleEvent).newState === 'open') {
      placePopover(this.panel().nativeElement, this.trigger().nativeElement, 288);
    }
  }

  protected saveName() {
    const name = this.name().trim();
    if (!name) return this.name.set(this.column().name);
    if (name !== this.column().name) this.changed.emit({ name });
  }

  protected setCategory(category: ColumnCategory) {
    if (category !== this.column().category) this.changed.emit({ category });
  }

  /** − at 1 — no limit; + without a limit — 1. */
  protected stepLimit(step: 1 | -1) {
    const now = this.column().wipLimit;
    const next = now === null ? (step > 0 ? 1 : null) : now + step < 1 ? null : now + step;
    if (next !== now) this.changed.emit({ wipLimit: next });
  }

  protected hide() {
    const panel = this.panel().nativeElement;
    if (panel.matches(':popover-open')) panel.hidePopover();
  }
}
