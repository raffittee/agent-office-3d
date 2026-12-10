// The UI's icon set (P10-31): small inline SVGs instead of emoji, so the chrome looks the same on every system and takes
// the text colour (`currentColor`) in both palettes. Stroke-based on a 24 px grid; no assets, no dependencies.
//
// - `ICONS` is the whole set (the inner markup of each 24x24 viewBox). `iconMarkup` gives an <svg> string; `icon` (in
//   icons.ts) builds the element. This file is pure, so Node tests can import it.
// - An icon is decoration by default (`aria-hidden`): the button or text next to it carries the name. Pass `label` for an
//   icon that stands alone, and it gets `role="img"` and an `aria-label` instead.
// - Not in here, on purpose: the activity icons the server sends with every activity (`ActivityDescription.icon`, shown
//   in the feed, the drawer and the sidebar) are content that belongs to the tool table, not UI chrome. The provider
//   shape glyphs (ui/../a11y.ts) are a colour-blind cue and stay text.

export const ICONS = {
  // the top bar and the desktop shell
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  frame: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  'rotate-left': '<path d="M5 8a8 8 0 1 1-1.5 6"/><path d="M5 3v5h5"/>',
  'rotate-right': '<path d="M19 8a8 8 0 1 0 1.5 6"/><path d="M19 3v5h-5"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8"/><path d="M12 17h.01"/>',
  widget: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="12" width="6" height="4" rx="1"/>',
  plug: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
  window: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  minimize: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  // the details drawer and the one-line summaries
  chat: '<path d="M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4a1 1 0 0 1-1-1z"/>',
  folder: '<path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 3-3 4-12 6"/>',
  hand: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 12V4.5a1.5 1.5 0 0 1 3 0V12M14 12V6.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-2.5 0-4-1.5-5.5-4L4 14.5a1.5 1.5 0 0 1 2.6-1.5L8 15"/>',
  hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3v3l5 6-5 6v3M17 3v3l-5 6 5 6v3"/>',
  'task-todo': '<rect x="4" y="4" width="16" height="16" rx="3"/>',
  'task-active': '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 8.5l5 3.5-5 3.5z"/>',
  'task-done': '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
  // the conversation view and the message box
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
} as const;

export type IconName = keyof typeof ICONS;

export interface IconOptions {
  /** CSS pixels; the glyph scales with it. Default 16. */
  size?: number;
  /** For an icon that stands alone: its accessible name. Without it the icon is hidden from screen readers. */
  label?: string;
  /** An extra class (the base class is always `ui-icon`). */
  className?: string;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The icon as an `<svg>` string (for tests and for markup built as text). Throws for an unknown name. */
export function iconMarkup(name: IconName, opts: IconOptions = {}): string {
  const body = ICONS[name];
  if (!body) throw new Error(`Unknown icon "${name}"`);
  const size = opts.size ?? 16;
  const a11y = opts.label ? `role="img" aria-label="${escapeAttr(opts.label)}"` : 'aria-hidden="true" focusable="false"';
  const cls = opts.className ? `ui-icon ${escapeAttr(opts.className)}` : 'ui-icon';
  return `<svg xmlns="${SVG_NS}" class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}
