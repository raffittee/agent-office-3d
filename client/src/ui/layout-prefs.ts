// First-run layout (P10-32): whether the sidebar starts collapsed. Pure, so it can be tested without a browser.

/** Below this window width (CSS px) the sidebar starts collapsed on a first run: it would cover a third of the office. */
export const SIDEBAR_AUTO_COLLAPSE_BELOW = 1100;

/**
 * Does the sidebar start collapsed? A choice the user saved (collapsing or expanding it, with the button or `L`) always
 * wins, at any width. With none saved (a first run, or after "Reset local data"), it starts collapsed on a window
 * narrower than SIDEBAR_AUTO_COLLAPSE_BELOW and open otherwise. The automatic choice is not saved, so a window that is
 * resized and reloaded gets the layout that fits it.
 */
export function sidebarCollapsedInitially(saved: boolean | undefined, viewportWidth: number): boolean {
  if (typeof saved === 'boolean') return saved;
  return viewportWidth < SIDEBAR_AUTO_COLLAPSE_BELOW;
}
