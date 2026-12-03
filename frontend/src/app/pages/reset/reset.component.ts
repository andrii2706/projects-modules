import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiAlertComponent, UiButtonComponent, UiButtonLinkDirective } from '@mr/ui';
import { AuthCardComponent } from '../../shared/components/auth-card/auth-card.component';
import { PASSWORD_RULE } from '../../shared/constants/projects.constants';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { isLinkToken, newPasswordProblem } from '../../shared/utils/auth-forms.utils';
import { apiMessage } from '../../shared/utils/projects.utils';

/** The link «новий пароль» of the letter: a new password (the other sessions of the account end). */
@Component({
  selector: 'app-reset',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AuthCardComponent,
    UiAlertComponent,
    RouterLink,
    UiButtonComponent,
    UiButtonLinkDirective,
  ],
  template: `
    <app-auth-card heading="Новий пароль">
      @if (done()) {
        <p class="mt-3 text-[15px]">Пароль змінено. Увійдіть з ним — і кодом з телефону.</p>
        <a uiButton="primary" class="mt-6 h-11 w-full text-[15px]" routerLink="/login">Увійти</a>
      } @else if (!validLink()) {
        <ui-alert class="mt-6">Посилання неповне — відкрийте його з листа ще раз.</ui-alert>
      } @else {
        <form class="mt-7 grid gap-5" (submit)="submit($event)" novalidate>
          <div>
            <label class="label" for="rs-password">Новий пароль</label>
            <input
              id="rs-password"
              class="input h-11"
              type="password"
              autocomplete="new-password"
              maxlength="200"
              aria-describedby="rs-rule"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
              [attr.aria-invalid]="touched() && !!problem()"
            />
          </div>
          <div>
            <label class="label" for="rs-repeat">Ще раз</label>
            <input
              id="rs-repeat"
              class="input h-11"
              type="password"
              autocomplete="new-password"
              maxlength="200"
              [value]="repeat()"
              (input)="repeat.set($any($event.target).value)"
            />
            <p
              id="rs-rule"
              class="mt-1.5 text-[13px]"
              [class]="touched() && problem() ? 'text-danger' : 'text-muted'"
            >
              {{ touched() && problem() ? problem() : rule }}
            </p>
          </div>
          @if (error()) {
            <ui-alert>{{ error() }}</ui-alert>
          }
          <ui-button
            class="w-full"
            variant="primary"
            type="submit"
            [busy]="busy()"
            [disabled]="busy()"
            buttonClass="h-11 text-[15px]"
          >
            Зберегти пароль
          </ui-button>
        </form>
      }
    </app-auth-card>
  `,
})
export class ResetComponent {
  private readonly auth = inject(ModuleAuthService);
  readonly token = input<string>();
  protected readonly rule = PASSWORD_RULE;
  protected readonly password = signal('');
  protected readonly repeat = signal('');
  protected readonly touched = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal(false);
  protected readonly validLink = computed(() => isLinkToken(this.token()));
  protected readonly problem = computed(() => newPasswordProblem(this.password(), this.repeat()));

  protected async submit(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    const token = this.token();
    if (this.problem() || this.busy() || !isLinkToken(token)) return;
    this.busy.set(true);
    try {
      await this.auth.reset(token, this.password());
      this.done.set(true);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося змінити пароль'));
    } finally {
      this.busy.set(false);
    }
  }
}
