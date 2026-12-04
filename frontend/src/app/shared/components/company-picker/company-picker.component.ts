import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { UiEmptyStateComponent, UiSelectComponent, type SelectOption } from '@mr/ui';
import { CompanyScopeService } from '../../services/company-scope.service';

/** «Усі компанії» — the value of the choice of no company. */
const ALL = '';

/**
 * The company of the page for the main administrator (he has none of his own, as in «Військовий облік»): a list
 * may show every company (`allowAll`), a page of one company waits for the choice and says so. Nothing for the
 * people of a company.
 */
@Component({
  selector: 'app-company-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiSelectComponent, UiEmptyStateComponent],
  template: `
    @if (scope.active()) {
      <div class="flex flex-wrap items-center gap-2">
        <label class="text-sm font-medium text-muted" [for]="inputId()">Компанія</label>
        <ui-select
          class="w-full min-w-0 sm:w-72"
          size="sm"
          [inputId]="inputId()"
          [options]="options()"
          [value]="scope.selected() ?? ALL"
          [clearable]="allowAll()"
          [searchable]="options().length > 7"
          [placeholder]="allowAll() ? 'Усі компанії' : 'Оберіть компанію'"
          (valueChange)="scope.select($any($event) || null)"
        />
      </div>
      @if (!allowAll() && scope.missing()) {
        <div class="card mt-4">
          <ui-empty-state icon="building" title="Оберіть компанію" [text]="hint()" />
        </div>
      }
    }
  `,
})
export class CompanyPickerComponent {
  protected readonly scope = inject(CompanyScopeService);
  protected readonly ALL = ALL;
  /** A list of every company may show them all; a page of one company needs one. */
  readonly allowAll = input(false);
  /** What the page shows once the company is chosen. */
  readonly hint = input(
    'Головний адміністратор бачить усі компанії — оберіть, дані якої показати.',
  );
  readonly inputId = input('company-scope');

  /** «Усі компанії» is the placeholder of a list (cleared by «×»), not an option. */
  protected readonly options = computed<SelectOption<string>[]>(() => this.scope.options());

  constructor() {
    void this.scope.load();
  }
}
