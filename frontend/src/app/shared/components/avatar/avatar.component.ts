import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initials } from '../../utils/projects.utils';

/** The round initials of a person; empty — «не призначено». */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'inline-grid shrink-0 place-items-center rounded-full leading-none font-semibold select-none',
    '[class]':
      "name() ? 'bg-brand-100 text-brand-700' : 'border border-dashed border-line-strong text-muted'",
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'name() ? size() * 0.4 : size() * 0.55',
    '[attr.title]': "name() || 'Не призначено'",
  },
  template: `{{ text() }}`,
})
export class AvatarComponent {
  readonly name = input<string | null | undefined>(null);
  readonly size = input(24);
  protected readonly text = computed(() => (this.name() ? initials(this.name()) : '?'));
}
