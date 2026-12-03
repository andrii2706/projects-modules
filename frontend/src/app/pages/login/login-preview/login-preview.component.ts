import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PREVIEW_COLUMNS, PREVIEW_PROJECT, PREVIEW_TONES } from './login-preview.constants';

/** What the module looks like — a small board drawn in markup (no screenshot), on the side of the sign-in page. */
@Component({
  selector: 'app-login-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'aria-hidden': 'true' },
  template: `
    <div class="ui-preview-frame">
      <div class="mb-3 flex items-center gap-2 px-1">
        <span class="size-2.5 rounded-full bg-brand-200"></span>
        <span class="text-[13px] font-medium text-white/90">{{ project }}</span>
        <span class="ml-auto text-[11px] text-white/50">Спринт 6</span>
      </div>
      <div class="grid grid-cols-3 gap-3">
        @for (col of columns; track col.title) {
          <div class="min-w-0 rounded-xl bg-ink/15 p-2">
            <div class="mb-2 flex items-center justify-between px-1 text-[11px] text-white/60">
              <span class="truncate">{{ col.title }}</span>
              <span class="font-mono">{{ col.count }}</span>
            </div>
            <div class="space-y-2">
              @for (card of col.cards; track card.key) {
                <div class="rounded-lg bg-surface p-2.5 text-ink shadow-sm">
                  @if (card.label; as l) {
                    <span
                      class="mb-1.5 inline-block rounded px-1.5 py-px text-[10px] font-medium"
                      [class]="tones[l.tone]"
                    >
                      {{ l.text }}
                    </span>
                  }
                  <p class="text-[12px] leading-snug font-medium">
                    {{ card.title }}
                  </p>
                  <div class="mt-2 flex items-center gap-1.5 text-[10px] text-muted">
                    @if (card.done) {
                      <svg
                        class="size-3 shrink-0 text-ok"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="3"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    }
                    <span class="font-mono" [class.line-through]="card.done">{{ card.key }}</span>
                    @if (card.due) {
                      <span class="rounded bg-danger/10 px-1 whitespace-nowrap text-danger">{{
                        card.due
                      }}</span>
                    }
                    <span
                      class="ml-auto grid size-5 place-items-center rounded-full bg-brand-100 text-[9px] font-semibold text-brand-700"
                    >
                      {{ card.initials }}
                    </span>
                  </div>
                </div>
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class LoginPreviewComponent {
  protected readonly project = PREVIEW_PROJECT;
  protected readonly columns = PREVIEW_COLUMNS;
  protected readonly tones = PREVIEW_TONES;
}
