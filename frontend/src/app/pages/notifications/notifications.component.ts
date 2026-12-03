import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import {
  CADENCE_ITEMS,
  DIGEST_ITEMS,
  NOTIFY_EVENT_ROWS,
} from '../../shared/constants/notifications.constants';
import type {
  NotificationSettingsChanges,
  NotifyEvent,
} from '../../shared/interfaces/notification.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { apiMessage, plural } from '../../shared/utils/projects.utils';
import { loaded } from '../../shared/utils/resource.utils';
import { delayedBusy, UiButtonComponent, UiPageLoaderComponent, UiToastService } from '@mr/ui';

/**
 * «Сповіщення на пошту»: about what the letters come, how often, the quiet at night, the summary of a lead.
 * Every change is saved at once.
 */
@Component({
  selector: 'app-notifications',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiPageLoaderComponent, NgTemplateOutlet, UiButtonComponent],
  templateUrl: './notifications.component.html',
})
export class NotificationsComponent {
  private readonly api = inject(ProjectsApiService);
  private readonly toasts = inject(UiToastService);

  protected readonly rows = NOTIFY_EVENT_ROWS;
  protected readonly cadences = CADENCE_ITEMS;
  protected readonly digests = DIGEST_ITEMS;
  protected readonly settings = resource({ loader: () => this.api.notificationSettings() });
  protected readonly view = computed(() => loaded(this.settings) ?? null);
  protected readonly saving = signal(false);
  protected readonly leadText = computed(() => {
    const v = this.view();
    if (!v) return '';
    if (v.leads) return `ви керуєте ${plural(v.leads, ['проєктом', 'проєктами', 'проєктами'])}`;
    return 'усі проєкти компанії';
  });

  protected async save(changes: NotificationSettingsChanges, done = 'Збережено') {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      this.settings.set(await this.api.saveNotificationSettings(changes));
      this.toasts.success(done);
    } catch (err) {
      this.toasts.error(apiMessage(err, 'Не вдалося зберегти'));
    } finally {
      this.saving.set(false);
    }
  }

  protected toggle(event: NotifyEvent, on: boolean) {
    void this.save({ events: { [event]: on } });
  }
  /** the loader of the page: after 200 ms, at least 400 ms (no flicker) */
  protected readonly loading = delayedBusy(computed(() => !this.settings.error() && !this.view()));
}
