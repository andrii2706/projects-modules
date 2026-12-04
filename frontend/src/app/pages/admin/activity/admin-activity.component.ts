import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import {
  delayedBusy,
  UiButtonComponent,
  UiPageLoaderComponent,
  UiSelectComponent,
  UiTableComponent,
} from '@mr/ui';
import { ADMIN_ACTIVITY_LIMIT } from '../../../shared/constants/admin.constants';
import { AdminApiService } from '../../../shared/services/admin-api.service';
import { CompanyScopeService } from '../../../shared/services/company-scope.service';
import { actionText, entityText, kyivDateTime } from '../../../shared/utils/admin.utils';
import { loaded } from '../../../shared/utils/resource.utils';

/**
 * «Журнал» of the main administrator: the latest entries of the journal of the whole module (or of one company) —
 * who, what, which record; the names of the changed fields only, never their values.
 */
@Component({
  selector: 'app-admin-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiButtonComponent, UiPageLoaderComponent, UiSelectComponent, UiTableComponent],
  templateUrl: './admin-activity.component.html',
})
export class AdminActivityComponent {
  private readonly api = inject(AdminApiService);
  protected readonly scope = inject(CompanyScopeService);
  protected readonly actionText = actionText;
  protected readonly entityText = entityText;
  protected readonly dateTime = kyivDateTime;

  /** The company of the journal; '' — the whole module (this page has its own filter). */
  protected readonly company = signal('');
  protected readonly entries = resource({
    params: () => ({ company: this.company() }),
    loader: ({ params }) => this.api.activity(params.company || null, ADMIN_ACTIVITY_LIMIT),
  });
  protected readonly loading = delayedBusy(
    computed(() => this.entries.isLoading() && !this.entries.hasValue()),
  );
  protected readonly rows = computed(() => loaded(this.entries) ?? []);

  constructor() {
    void this.scope.load();
  }
}
