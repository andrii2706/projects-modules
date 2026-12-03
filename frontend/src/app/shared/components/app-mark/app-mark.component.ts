import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiAppIconComponent } from '@mr/ui';

/** The mark of «Керування проєктами» — the same icon as its tab in the browser (the tile of the library). */
@Component({
  selector: 'app-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiAppIconComponent],
  host: { class: 'inline-block shrink-0 leading-none' },
  template: `<ui-app-icon app="projects" [size]="size()" />`,
})
export class AppMarkComponent {
  readonly size = input(34);
}
