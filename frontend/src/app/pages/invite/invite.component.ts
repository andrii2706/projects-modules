import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  UiAlertComponent,
  UiButtonComponent,
  UiButtonLinkDirective,
  UiPageLoaderComponent,
} from '@mr/ui';
import { AuthCardComponent } from '../../shared/components/auth-card/auth-card.component';
import { INVITE_ROLE_LABELS, PASSWORD_RULE } from '../../shared/constants/projects.constants';
import type { InvitationInfo, LinkPageState } from '../../shared/interfaces/auth.interface';
import { ModuleAuthService } from '../../shared/services/module-auth.service';
import { isLinkToken, nameProblem, newPasswordProblem } from '../../shared/utils/auth-forms.utils';
import { apiMessage } from '../../shared/utils/projects.utils';

/** The link of an invitation of a head: whom it invites, then the person's name and password. */
@Component({
  selector: 'app-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AuthCardComponent,
    UiAlertComponent,
    RouterLink,
    UiPageLoaderComponent,
    UiButtonComponent,
    UiButtonLinkDirective,
  ],
  templateUrl: './invite.component.html',
})
export class InviteComponent {
  private readonly auth = inject(ModuleAuthService);
  readonly token = input<string>();
  protected readonly rule = PASSWORD_RULE;
  protected readonly roles = INVITE_ROLE_LABELS;

  protected readonly state = signal<LinkPageState>('checking');
  protected readonly info = signal<InvitationInfo | null>(null);
  protected readonly fullName = signal('');
  protected readonly password = signal('');
  protected readonly repeat = signal('');
  protected readonly touched = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly problems = computed(() => ({
    fullName: nameProblem(this.fullName(), 'прізвище та ім’я'),
    password: newPasswordProblem(this.password(), this.repeat(), this.info()?.email ?? ''),
  }));

  constructor() {
    afterNextRender(() => void this.load());
  }

  private async load() {
    const token = this.token();
    if (!isLinkToken(token)) {
      this.error.set('Посилання неповне — відкрийте його з листа ще раз.');
      this.state.set('invalid');
      return;
    }
    try {
      this.info.set(await this.auth.invitation(token));
      this.state.set('form');
    } catch (err) {
      this.error.set(apiMessage(err, 'Запрошення недійсне'));
      this.state.set('invalid');
    }
  }

  protected async submit(event: Event) {
    event.preventDefault();
    this.touched.set(true);
    this.error.set('');
    const token = this.token();
    const { fullName, password } = this.problems();
    if (fullName || password || this.busy() || !isLinkToken(token)) return;
    this.busy.set(true);
    try {
      await this.auth.acceptInvitation(token, this.fullName(), this.password());
      this.state.set('done');
    } catch (err) {
      this.error.set(apiMessage(err, 'Не вдалося прийняти запрошення'));
    } finally {
      this.busy.set(false);
    }
  }
}
