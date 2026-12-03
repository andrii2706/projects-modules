import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TYPE_COLORS, TYPE_FILLED, TYPE_ICONS } from '../../constants/projects.constants';
import { VocabularyService } from '../../services/vocabulary.service';
import type { IssueType } from '../../interfaces/project.interface';

/** The coloured square of the kind of a card: epic, story, task, bug, subtask (named in the words of the company). */
@Component({
  selector: 'app-type-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-grid shrink-0 place-items-center rounded-[5px]',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.background]': 'color()',
    '[attr.title]': 'label()',
    role: 'img',
    '[attr.aria-label]': 'label()',
  },
  template: `
    <svg
      [attr.width]="size() * 0.74"
      [attr.height]="size() * 0.74"
      viewBox="0 0 24 24"
      [attr.fill]="filled() ? '#fff' : 'none'"
      stroke="#fff"
      stroke-width="2.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path [attr.d]="icon()" />
    </svg>
  `,
})
export class TypeIconComponent {
  readonly type = input.required<IssueType>();
  /** 18 px on cards and lists; 16 beside a key in a line of text. */
  readonly size = input(18);
  protected readonly color = computed(() => TYPE_COLORS[this.type()]);
  protected readonly icon = computed(() => TYPE_ICONS[this.type()]);
  protected readonly filled = computed(() => TYPE_FILLED.includes(this.type()));
  private readonly vocabulary = inject(VocabularyService);
  /** In the words of the company: «Епік» for IT, «Робота» for an audit firm… */
  protected readonly label = computed(() => this.vocabulary.words().types[this.type()]);
}
