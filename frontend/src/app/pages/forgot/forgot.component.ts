import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { UiAlertComponent, UiButtonComponent } from '@mr/ui';
import { AuthCardComponent } from '../../shared/components/auth-card/auth-card.component';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { emailProblem } from '../../shared/utils/auth-forms.utils';
import { apiMessage } from '../../shared/utils/projects.utils';

/** «Забули пароль»: a link for a new password goes to the email (the same answer for any email). */
@Component({
  selector: 'app-forgot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthCardComponent, UiAlertComponent, UiButtonComponent],
  template: `
    <app-auth-card heading="Новий пароль">
      @if (sent()) {
        <ui-alert class="mt-6" tone="warning" heading="Перевірте пошту">{{ sent() }}</ui-alert>
        <p class="mt-4 text-[14px] text-muted">
          Посилання діє годину. Код з телефону лишається той самий.
        </p>
      } @else {
        <p class="mt-2 text-[15px] text-muted">
          Вкажіть email облікового запису — надішлемо посилання, за яким задасте новий пароль.
        </p>
        <form class="mt-7 grid gap-5" (submit)="submit($event)" novalidate>
          <div>
            <label class="label" for="fg-email">Email</label>
            <input
              id="fg-email"
              class="input h-11"
              type="email"
              autocomplete="username"
              inputmode="email"
              maxlength="200"
              placeholder="name@company.ua"
              [value]="email()"
              (input)="email.set($any($event.target).value)"
              [attr.aria-invalid]="touched() && !!problem()"
            />
            @if (touched() && problem()) {
              <p class="mt-1.5 text-[13px] text-danger">{{ problem() }}</p>
            }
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
            Надіслати посилання
          </ui-button>
        </form>
      }
    </app-auth-card>
  `,
})
export class ForgotComponent {
  private readonly auth = inject(ModuleAuthService);
  protected readonly email = signal('');
  protected readonly touched = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly sent = signal('');
  protected readonly problem = computed(() => emailProblem(this.email()));

  protected async submit(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    if (this.problem() || this.busy()) return;
    this.busy.set(true);
    try {
      this.sent.set((await this.auth.forgot(this.email())).message);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося надіслати — спробуйте ще раз'));
    } finally {
      this.busy.set(false);
    }
  }
}
