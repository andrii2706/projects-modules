import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  SELECT_PANEL_GAP,
  SELECT_PANEL_MAX_HEIGHT,
  SELECT_SEARCH_FROM,
} from '../../constants/select.constants';
import type { SelectOption, SelectSize } from '../../interfaces/select.interface';
import { initials } from '../../utils/projects.utils';
import { panelPlacement, typeAheadIndex, type PanelPlace } from '../../utils/select.utils';

let seq = 0;

/**
 * The drop-down list of the application instead of the native <select>: a white panel under the field, the chosen
 * item with a tick, the item under the mouse in the colour of the app; an item may carry the initials of a person,
 * the square of an issue type, a dot or a sign, and a second line. From 9 items — a search box. Keyboard: ↑ ↓ Enter
 * Esc, letters jump to an item. The panel lives in the top layer (popover), so a modal window or a scrolled column
 * does not cut it; no room below — it opens upwards; on a phone it comes up from the bottom.
 */
@Component({
  selector: 'app-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  host: { class: 'relative block' },
  templateUrl: './select.component.html',
})
export class SelectComponent {
  private readonly document = inject(DOCUMENT);

  readonly value = model('');
  readonly options = input<readonly SelectOption[]>([]);
  readonly placeholder = input('Оберіть…');
  /** The id of the button — for `<label for>`. */
  readonly inputId = input<string | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);
  /** The heading of the panel on a phone; by default — the aria-label. */
  readonly title = input<string | undefined>(undefined);
  /** A search box in the list; by default — from 9 items. */
  readonly searchable = input<boolean | undefined>(undefined);
  readonly size = input<SelectSize>('md');
  readonly disabled = input(false);
  readonly invalid = input(false);
  /** The panel at least as wide as this (a narrow «sm» field with long items). */
  readonly minPanelWidth = input(0);
  /** A pick by the user (not a change of `value` from outside). */
  readonly picked = output<string>();

  protected readonly listId = `app-select-${++seq}`;
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');

  protected readonly open = signal(false);
  protected readonly sheet = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly place = signal<PanelPlace | null>(null);
  protected readonly initials = initials;

  protected readonly selected = computed(
    () => this.options().find((o) => o.value === this.value()) ?? null,
  );
  protected readonly showSearch = computed(
    () => this.searchable() ?? this.options().length >= SELECT_SEARCH_FROM,
  );
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.options();
    return q
      ? all.filter((o) => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q))
      : all;
  });

  focus(options?: FocusOptions) {
    this.button().nativeElement.focus(options);
  }

  protected toggle() {
    if (this.open()) this.close(true);
    else this.show();
  }

  private show() {
    if (this.disabled() || this.open()) return;
    const view = this.document.defaultView;
    if (!view) return;
    const rect = this.button().nativeElement.getBoundingClientRect();
    const sheet = view.matchMedia('(max-width: 639px)').matches;
    this.sheet.set(sheet);
    this.place.set(
      sheet
        ? null
        : panelPlacement(rect, view.innerWidth, view.innerHeight, {
            gap: SELECT_PANEL_GAP,
            maxHeight: SELECT_PANEL_MAX_HEIGHT,
            minWidth: this.minPanelWidth(),
          }),
    );
    this.query.set('');
    this.active.set(
      Math.max(
        0,
        this.options().findIndex((o) => o.value === this.value()),
      ),
    );
    this.open.set(true);
    const panel = this.panel().nativeElement;
    panel.showPopover?.();
    view.addEventListener('scroll', this.onScroll, true);
    view.addEventListener('resize', this.onResize);
    this.document.addEventListener('pointerdown', this.onPointerDown, true);
    queueMicrotask(() => {
      this.searchInput()?.nativeElement.focus();
      this.scrollActive();
    });
  }

  close(refocus = false) {
    if (!this.open()) return;
    this.open.set(false);
    const panel = this.panel().nativeElement;
    if (panel.matches(':popover-open')) panel.hidePopover?.();
    const view = this.document.defaultView;
    view?.removeEventListener('scroll', this.onScroll, true);
    view?.removeEventListener('resize', this.onResize);
    this.document.removeEventListener('pointerdown', this.onPointerDown, true);
    if (refocus) this.focus();
  }

  protected pick(value: string) {
    const changed = value !== this.value();
    this.value.set(value);
    this.close(true);
    if (changed) this.picked.emit(value);
  }

  protected onKeydown(event: KeyboardEvent) {
    const list = this.filtered();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!this.open()) return this.show();
        this.active.update((i) => Math.min(i + 1, list.length - 1));
        this.scrollActive();
        return;
      case 'ArrowUp':
        event.preventDefault();
        if (!this.open()) return this.show();
        this.active.update((i) => Math.max(i - 1, 0));
        this.scrollActive();
        return;
      case 'Home':
      case 'End':
        if (!this.open()) return;
        event.preventDefault();
        this.active.set(event.key === 'Home' ? 0 : list.length - 1);
        this.scrollActive();
        return;
      case 'Enter':
      case ' ':
        if (event.key === ' ' && this.showSearch() && this.open()) return;
        event.preventDefault();
        if (!this.open()) return this.show();
        if (list[this.active()]) this.pick(list[this.active()]!.value);
        return;
      case 'Escape':
        if (this.open()) {
          // only the list closes, not the modal window around it
          event.preventDefault();
          event.stopPropagation();
          this.close(true);
        }
        return;
      case 'Tab':
        this.close();
        return;
    }
    // letters: to the next item that starts with them (no search box — it takes the letters itself)
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !this.showSearch()
    ) {
      const index = typeAheadIndex(
        list,
        event.key,
        this.open() ? this.active() : list.findIndex((o) => o.value === this.value()),
      );
      if (index < 0) return;
      event.preventDefault();
      if (this.open()) {
        this.active.set(index);
        this.scrollActive();
      } else {
        this.pick(list[index]!.value);
      }
    }
  }

  protected onQuery(value: string) {
    this.query.set(value);
    this.active.set(0);
  }

  private scrollActive() {
    queueMicrotask(() =>
      this.panel()
        .nativeElement.querySelector('[data-active="true"]')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  /** A scroll of the page or of a column moves the field away — the list closes; its own scroll — not. */
  private readonly onScroll = (event: Event) => {
    if (!this.panel().nativeElement.contains(event.target as Node)) this.close();
  };

  private readonly onResize = () => this.close();

  private readonly onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node;
    const panel = this.panel().nativeElement;
    // on a phone the panel covers the screen: a tap on the dim around the sheet closes it
    if (target === panel) return this.close(true);
    if (panel.contains(target) || this.button().nativeElement.contains(target)) return;
    this.close();
  };
}
