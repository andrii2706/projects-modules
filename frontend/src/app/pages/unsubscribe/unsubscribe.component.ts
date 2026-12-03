import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppMarkComponent } from '../../shared/components/app-mark/app-mark.component';
import type { UnsubscribeResult } from '../../shared/interfaces/notification.interface';
import { ProjectsApiService } from '../../shared/services/projects-api.service';
import { apiMessage } from '../../shared/utils/projects.utils';
import { UiButtonLinkDirective } from '@mr/ui';

/**
 * A link «Відписатися» / «Не стежити» / «Вимкнути підсумок» of a letter: works without signing in — the token of
 * the link names the person and what to turn off. Done in the browser (a mail scanner that only opens the page
 * turns nothing off).
 */
@Component({
  selector: 'app-unsubscribe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppMarkComponent, RouterLink, UiButtonLinkDirective],
  host: { class: 'flex min-h-screen items-center justify-center p-4' },
  template: `
    <div class="card w-full max-w-md p-8 text-center">
      <app-mark class="mx-auto" [size]="48" />
      @if (result(); as r) {
        <h1 class="mt-4 text-[22px] font-semibold">{{ title(r) }}</h1>
        <p class="mt-2 text-sm text-muted">
          Повернути листи можна в застосунку: меню профілю → «Сповіщення на пошту».
        </p>
        <a uiButton="secondary" class="mt-6 w-full" routerLink="/notifications"
          >Налаштувати сповіщення</a
        >
      } @else if (error()) {
        <h1 class="mt-4 text-[22px] font-semibold">Не вийшло</h1>
        <p class="mt-2 text-sm text-muted">{{ error() }}</p>
        <a uiButton="secondary" class="mt-6 w-full" routerLink="/notifications"
          >Налаштувати сповіщення</a
        >
      } @else {
        <h1 class="mt-4 text-[22px] font-semibold">Вимикаємо листи…</h1>
      }
    </div>
  `,
})
export class UnsubscribeComponent {
  private readonly api = inject(ProjectsApiService);

  /** ?t= — the token of the link. */
  readonly t = input<string>();
  protected readonly result = signal<UnsubscribeResult | null>(null);
  protected readonly error = signal('');

  constructor() {
    afterNextRender(() => void this.run());
  }

  private async run() {
    const token = this.t();
    if (!token) return this.error.set('У посиланні немає ключа — відкрийте його з листа ще раз.');
    try {
      this.result.set(await this.api.unsubscribe(token));
    } catch (err) {
      this.error.set(apiMessage(err, 'Посилання пошкоджене або застаріле.'));
    }
  }

  protected title(r: UnsubscribeResult): string {
    if (r.done === 'issue') return `Листів про ${r.issueKey ?? 'задачу'} більше не буде`;
    if (r.done === 'digest') return 'Підсумок для керівника вимкнено';
    return 'Ви відписалися від усіх листів';
  }
}
