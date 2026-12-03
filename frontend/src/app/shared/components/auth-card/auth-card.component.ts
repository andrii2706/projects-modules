import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COPYRIGHT_TEXT, MODULE_TITLE } from '../../constants/projects.constants';
import { AppMarkComponent } from '../app-mark/app-mark.component';

/** The frame of the pages of the account (sign-up, a new password, an invitation): the mark, a card, the way back. */
@Component({
  selector: 'app-auth-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppMarkComponent, RouterLink],
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <header class="flex items-center gap-3 px-5 pt-5 sm:px-8">
      <app-mark [size]="36" />
      <span class="text-[15px] font-semibold">{{ title }}</span>
    </header>
    <main class="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
      <div class="w-full" [class]="wide() ? 'max-w-[520px]' : 'max-w-[420px]'">
        <h1 class="text-[28px] leading-tight font-semibold tracking-tight">{{ heading() }}</h1>
        <ng-content />
        @if (back()) {
          <p class="mt-8 border-t border-line pt-5 text-[14px]">
            <a routerLink="/login" class="cursor-pointer">← До входу</a>
          </p>
        }
      </div>
    </main>
    <footer class="px-5 pb-5 text-center text-[12px] text-muted sm:px-8">{{ copyright }}</footer>
  `,
})
export class AuthCardComponent {
  readonly heading = input.required<string>();
  readonly wide = input(false);
  readonly back = input(true);
  protected readonly title = MODULE_TITLE;
  protected readonly copyright = COPYRIGHT_TEXT;
}
