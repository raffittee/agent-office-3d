// The HUD's chips (P10-11) and the "Reconnecting…" rule, as pure data. `hud.ts` draws them.
import { t } from '../../../shared/i18n';
import type { ConnectionState } from '../net/store';

export interface HudInput {
  /** Walk mode is on (the player steers the Boss). */
  walking: boolean;
  /** Agents that are waiting for the owner. */
  waitingCount: number;
  /** Ambient mode: the chrome is hidden. */
  ambient: boolean;
  /** The Boss is on and has a desk to walk from: otherwise there is nothing to walk. */
  boss: boolean;
}

export interface HudChip {
  id: 'walk' | 'next' | 'ambient';
  label: string;
  /** The keyboard shortcut (shown on the chip). */
  key: string;
  title: string;
  /** A toggle's state (aria-pressed); undefined for a plain button. */
  pressed?: boolean;
  /** Drawn in the reserved "needs you" hue: only when somebody needs the owner. */
  alert: boolean;
  /** Shown beside the label when above zero. */
  count?: number;
}

export function hudModel(i: HudInput): HudChip[] {
  const chips: HudChip[] = [];
  if (i.boss) {
    chips.push({
      id: 'walk',
      label: t('Walk'),
      key: 'G',
      title: i.walking ? t('Stop walking the Boss (G or Esc)') : t('Walk the Boss yourself: click the floor to send it there (G)'),
      pressed: i.walking,
      alert: false,
    });
  }
  chips.push({
    id: 'next',
    label: t('Next needs you'),
    key: 'J',
    title: i.waitingCount > 0 ? t('Go to the next agent that needs you and open its card (J)') : t('Nobody needs you right now (J)'),
    alert: i.waitingCount > 0,
    ...(i.waitingCount > 0 ? { count: i.waitingCount } : {}),
  });
  chips.push({
    id: 'ambient',
    label: t('Ambient'),
    key: 'H',
    title: i.ambient ? t('Show the panels again (H or Esc)') : t('Hide the panels and just watch the office (H)'),
    pressed: i.ambient,
    alert: false,
  });
  return chips;
}

/**
 * Does the "Reconnecting…" pill show? While the stream is down: closed, or connecting again after it had been open (a
 * first connection at page load is not a "re"-connection). Mock mode never shows it.
 */
export function showReconnecting(connection: ConnectionState, everOpen: boolean): boolean {
  if (connection === 'closed') return true;
  return connection === 'connecting' && everOpen;
}
