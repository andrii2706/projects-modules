import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiAlertComponent, UiButtonLinkDirective, UiPageLoaderComponent } from '@mr/ui';
import { AuthCardComponent } from '../../shared/components/auth-card/auth-card.component';
import type { LinkPageState } from '../../shared/interfaces/auth.interface';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { isLinkToken } from '../../shared/utils/auth-forms.utils';
import { apiMessage } from '../../shared/utils/projects.utils';

/** The link of the sign-up letter: the company and the account of its head are created now. */
@Component({
  selector: 'app-signup-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AuthCardComponent,
    UiAlertComponent,
    RouterLink,
    UiPageLoaderComponent,
    UiButtonLinkDirective,
  ],
  template: `
    <app-auth-card heading="Підтвердження реєстрації">
      @switch (state()) {
        @case ('checking') {
          <ui-page-loader label="Створюємо компанію…" />
        }
        @case ('done') {
          <p class="mt-3 text-[15px]">
            Компанію зареєстровано. Увійдіть як <b>{{ email() }}</b> — під час першого входу
            налаштуєте код з телефону.
          </p>
          <a uiButton="primary" class="mt-6 h-11 w-full text-[15px]" routerLink="/login">Увійти</a>
        }
        @default {
          <ui-alert class="mt-6">{{ error() }}</ui-alert>
          <a uiButton="secondary" class="mt-5" routerLink="/signup">Зареєструватися ще раз</a>
        }
      }
    </app-auth-card>
  `,
})
export class SignupConfirmComponent {
  private readonly auth = inject(ModuleAuthService);
  readonly token = input<string>();
  protected readonly state = signal<LinkPageState>('checking');
  protected readonly email = signal('');
  protected readonly error = signal('');

  constructor() {
    // in the browser only: the server never uses up the link (a preview of a mail client does not either)
    afterNextRender(() => void this.confirm());
  }

  private async confirm() {
    const token = this.token();
    if (!isLinkToken(token)) {
      this.error.set('Посилання неповне — відкрийте його з листа ще раз.');
      this.state.set('invalid');
      return;
    }
    try {
      this.email.set((await this.auth.confirmSignup(token)).email);
      this.state.set('done');
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося підтвердити реєстрацію'));
      this.state.set('invalid');
    }
  }
}
