import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { UiAlertComponent, UiButtonComponent } from '@mr/ui';
import { AuthCardComponent } from '../../shared/components/auth-card/auth-card.component';
import { PASSWORD_RULE } from '../../shared/constants/projects.constants';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import {
  companyCodeProblem,
  emailProblem,
  nameProblem,
  newPasswordProblem,
} from '../../shared/utils/auth-forms.utils';
import { apiMessage } from '../../shared/utils/projects.utils';

/**
 * The sign-up of a company by its head: the company, the person, the email and a password. Nothing is created until
 * the link of the letter is opened (the email is confirmed); the answer is the same whatever the email is. A stage
 * without mail (SIGNUP_CONFIRM_EMAIL=false on the API) makes the account at once — the page goes to the first sign-in.
 */
@Component({
  selector: 'app-signup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthCardComponent, UiAlertComponent, RouterLink, UiButtonComponent],
  templateUrl: './signup.component.html',
})
export class SignupComponent {
  private readonly auth = inject(ModuleAuthService);
  private readonly router = inject(Router);
  protected readonly rule = PASSWORD_RULE;

  protected readonly companyName = signal('');
  protected readonly edrpou = signal('');
  protected readonly fullName = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly repeat = signal('');
  protected readonly touched = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** The answer of the API (the letter is on its way). */
  protected readonly sent = signal('');

  protected readonly problems = computed(() => ({
    companyName: nameProblem(this.companyName(), 'назву компанії'),
    edrpou: companyCodeProblem(this.edrpou()),
    fullName: nameProblem(this.fullName(), 'прізвище та ім’я'),
    email: emailProblem(this.email()),
    password: newPasswordProblem(this.password(), this.repeat(), this.email()),
  }));
  private readonly valid = computed(() => Object.values(this.problems()).every((p) => !p));

  protected async submit(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    try {
      const answer = await this.auth.signup({
        companyName: this.companyName(),
        edrpou: this.edrpou(),
        fullName: this.fullName(),
        email: this.email(),
        password: this.password(),
      });
      this.password.set('');
      this.repeat.set('');
      // a stage without mail: the account is made already — straight to the first sign-in
      if (answer.confirmed) {
        await this.router.navigate(['/login'], {
          queryParams: { registered: 1, email: answer.email ?? this.email().trim() },
        });
        return;
      }
      this.sent.set(answer.message);
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося зареєструвати — спробуйте ще раз'));
    } finally {
      this.busy.set(false);
    }
  }
}
