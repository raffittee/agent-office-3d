// The HUD (P10-11): a small row of chips at the bottom of the office, above the activity panel: Walk (G), Next needs you
// (J) and Ambient (H), and the quiet "Reconnecting…" pill. The chips mirror the keyboard shortcuts; the state they show
// comes from `hudModel` (pure). Colours are the design tokens: the reserved "needs you" hue only on Next, only when
// somebody is waiting.
import { t } from '../../../shared/i18n';
import type { OfficeStore } from '../net/store';
import { el } from './dom';
import { hudModel, showReconnecting, type HudChip, type HudInput } from './hud-model';

export interface Hud {
  readonly el: HTMLElement;
  /** Redraws the chips that changed. Cheap enough to call often. */
  update(input: HudInput): void;
}

export function createHud(store: OfficeStore, actions: Record<HudChip['id'], () => void>, feed: HTMLElement | null): Hud {
  const root = el('div', 'ui-hud');
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', t('Office controls'));
  // the pill is a live region that is always in the page: its text changes, so a screen reader hears it
  const pill = el('div', 'ui-reconnect');
  pill.setAttribute('role', 'status');
  const row = el('div', 'ui-hud-chips');
  root.append(pill, row);

  const buttons = new Map<HudChip['id'], { b: HTMLButtonElement; label: HTMLElement; count: HTMLElement }>();
  let last = '';
  const update = (input: HudInput) => {
    const chips = hudModel(input);
    const key = JSON.stringify(chips);
    if (key === last) return;
    last = key;
    const ids = new Set(chips.map((c) => c.id));
    for (const [id, v] of buttons) {
      if (!ids.has(id)) {
        v.b.remove();
        buttons.delete(id);
      }
    }
    chips.forEach((c, i) => {
      let v = buttons.get(c.id);
      if (!v) {
        const b = el('button', 'ui-hud-chip');
        b.type = 'button';
        const label = el('span', 'ui-hud-label');
        const count = el('span', 'ui-hud-count');
        const kbd = el('kbd', '', c.key);
        kbd.setAttribute('aria-hidden', 'true');
        b.append(label, count, kbd);
        b.addEventListener('click', () => actions[c.id]());
        v = { b, label, count };
        buttons.set(c.id, v);
      }
      v.label.textContent = c.label;
      v.count.textContent = c.count ? String(c.count) : '';
      v.b.title = c.title;
      v.b.setAttribute('aria-label', `${c.label}${c.count ? ` (${c.count})` : ''}. ${c.title}`);
      if (c.pressed === undefined) v.b.removeAttribute('aria-pressed');
      else v.b.setAttribute('aria-pressed', String(c.pressed));
      v.b.classList.toggle('alert', c.alert);
      if (row.children[i] !== v.b) row.insertBefore(v.b, row.children[i] ?? null);
    });
  };

  // "Reconnecting…": the stream is down: say so quietly, and take the colour out of the office so it reads as stale
  let everOpen = store.connection === 'open';
  const renderConn = () => {
    if (store.connection === 'open') everOpen = true;
    const down = showReconnecting(store.connection, everOpen);
    pill.textContent = down ? t('Reconnecting…') : '';
    document.documentElement.classList.toggle('ui-reconnecting', down);
  };
  store.on('connection', renderConn);
  renderConn();

  // sit just above the activity panel, whatever its height (collapsed, open, or hidden in the widget). The two heights
  // are page-wide variables: the Requests panel rises above the HUD on narrow screens and in ambient mode.
  const page = document.documentElement.style;
  if (feed && typeof ResizeObserver !== 'undefined') {
    const sync = () => page.setProperty('--feed-h', `${feed.offsetHeight}px`);
    new ResizeObserver(sync).observe(feed);
    sync();
  }
  if (typeof ResizeObserver !== 'undefined') {
    const sync = () => page.setProperty('--hud-h', `${root.offsetHeight}px`);
    new ResizeObserver(sync).observe(root);
    sync();
  }
  return { el: root, update };
}
