import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { UiButtonComponent } from '@mr/ui';
import { STORY_POINT_OPTIONS } from '../../constants/time.constants';

/** Story points as buttons of the planning poker: 0, 1, 2, 3, 5, 8, 13, 21 and «?» (no estimate). */
@Component({
  selector: 'app-points-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiButtonComponent],
  host: { class: 'block' },
  template: `
    <div role="group" class="flex flex-wrap gap-1" [attr.aria-label]="label()">
      @for (p of points; track p) {
        <ui-button
          [variant]="value() === p ? 'primary' : 'secondary'"
          [size]="small() ? 'sm' : 'md'"
          buttonClass="h-8 min-w-8 px-1.5 tabular-nums"
          [pressed]="value() === p"
          [disabled]="disabled()"
          (click)="picked.emit(p)"
        >
          {{ p }}
        </ui-button>
      }
      <ui-button
        [variant]="value() === null ? 'primary' : 'secondary'"
        [size]="small() ? 'sm' : 'md'"
        buttonClass="h-8 min-w-8 px-1.5"
        [pressed]="value() === null"
        title="Не оцінено"
        label="Не оцінено"
        [disabled]="disabled()"
        (click)="picked.emit(null)"
      >
        ?
      </ui-button>
    </div>
  `,
})
export class PointsPickerComponent {
  readonly value = input<number | null>(null);
  readonly disabled = input(false);
  readonly small = input(false);
  readonly label = input('Story points');
  readonly picked = output<number | null>();
  protected readonly points = STORY_POINT_OPTIONS;
}
