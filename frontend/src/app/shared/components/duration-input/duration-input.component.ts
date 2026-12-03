import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { DURATION_HINT } from '../../constants/time.constants';
import { durationInput, parseDuration } from '../../utils/time.utils';

/**
 * Time as Jira takes it: «2г 30хв», «1д», «45хв» (a bare number — hours). The value is minutes; a wrong text says so
 * under the field at once, before anything is saved. Leaving the field (or Enter) sets the hours: the text becomes
 * the canonical one — «2» → «2г», «90хв» → «1г 30хв», «1.5» → «1г 30хв» — and the value goes out.
 */
@Component({
  selector: 'app-duration-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <input
      class="input h-[38px] w-full font-mono"
      [class.border-danger]="error()"
      autocomplete="off"
      [attr.id]="inputId() || null"
      [attr.aria-invalid]="!!error() || null"
      [attr.aria-describedby]="inputId() ? inputId() + '-hint' : null"
      [placeholder]="placeholder()"
      [value]="text()"
      [disabled]="disabled()"
      (input)="text.set($any($event.target).value); error.set('')"
      (blur)="commit($any($event.target))"
      (keydown.enter)="$event.preventDefault(); commit($any($event.target))"
    />
    @if (error()) {
      <p class="mt-1 text-xs text-danger" role="alert">{{ error() }}</p>
    } @else if (hint()) {
      <p class="mt-1 text-xs text-muted" [attr.id]="inputId() ? inputId() + '-hint' : null">
        {{ hintText }}
      </p>
    }
  `,
})
export class DurationInputComponent {
  /** Minutes; null — empty. */
  readonly value = input<number | null>(null);
  readonly inputId = input('');
  readonly placeholder = input('2г 30хв');
  readonly disabled = input(false);
  readonly hint = input(true);
  readonly valueChange = output<number | null>();

  protected readonly hintText = DURATION_HINT;
  protected readonly text = linkedSignal(() => durationInput(this.value()));
  protected readonly error = signal('');

  /** The minutes typed now (null — empty or wrong) — for a form that submits without leaving the field. */
  current(): number | null | 'invalid' {
    const t = this.text().trim();
    if (!t) return null;
    return parseDuration(t) ?? 'invalid';
  }

  protected commit(field: HTMLInputElement) {
    const value = this.current();
    if (value === 'invalid') {
      this.error.set('Не розібрав час — напишіть, наприклад, «2г 30хв», «1д» або «45хв»');
      return;
    }
    // what was typed, the way the field shows it — at once, not after the answer of the server (straight into the
    // field too: «1,5» after «1г 30хв» is the same text for the binding, it would not repaint)
    const shown = durationInput(value);
    this.text.set(shown);
    field.value = shown;
    if (value !== this.value()) this.valueChange.emit(value);
  }
}
