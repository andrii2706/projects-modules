import { SELECT_PANEL_GAP, uiPanelPlacement } from '@mr/ui';

/**
 * Puts a popover (the top layer, fixed) next to the button that opened it: under its right edge, or above it
 * when there is no room below; never past the edges of the window.
 */
export function placePopover(
  panel: HTMLElement,
  trigger: HTMLElement,
  width: number,
  maxHeight = 480,
) {
  const view = trigger.ownerDocument.defaultView;
  if (!view) return;
  const r = trigger.getBoundingClientRect();
  const place = uiPanelPlacement(
    { top: r.top, bottom: r.bottom, left: r.right - width, width },
    view.innerWidth,
    view.innerHeight,
    { gap: SELECT_PANEL_GAP, maxHeight },
  );
  panel.style.top = `${place.top}px`;
  panel.style.left = `${place.left}px`;
  panel.style.width = `${place.width}px`;
  panel.style.maxHeight = `${place.maxHeight}px`;
  panel.style.transform = place.up ? 'translateY(-100%)' : '';
}
