// Tiny DOM helpers for the panels.
import { icon, type IconName } from './icons';
import type { AgentLine } from './model';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(label: string, title: string, onClick: () => void, cls = 'ui-btn'): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', onClick);
  return b;
}

/** A button that holds only an icon (P10-31): `title` is both the tooltip and the accessible name. */
export function iconButton(name: IconName, title: string, onClick: () => void, cls = 'ui-btn', size = 18): HTMLButtonElement {
  const b = button('', title, onClick, cls);
  b.append(icon(name, { size }));
  return b;
}

/** An icon and its text in one span, for a button or a line that has both (the icon is decoration). */
export function iconText(name: IconName, text: string, cls = 'ui-icon-text'): HTMLSpanElement {
  const s = el('span', cls);
  s.append(icon(name), text);
  return s;
}

/** A button with an icon in front of its label; the label is the accessible name, `title` the tooltip. */
export function iconLabelButton(name: IconName, label: string, title: string, onClick: () => void, cls = 'ui-btn'): HTMLButtonElement {
  const b = button('', title, onClick, cls);
  b.append(icon(name), label);
  return b;
}

/** The nodes of an agent's one-line summary: the hand icon for "needs you", else the server's activity icon and text. */
export function lineNodes(l: AgentLine): (Node | string)[] {
  if (l.waiting) return [icon('hand'), ' ', l.text];
  return [l.glyph ? `${l.glyph} ${l.text}` : l.text];
}

export function badge(text: string, color: string): HTMLSpanElement {
  const b = el('span', 'ui-badge', text);
  b.style.background = color;
  return b;
}

/** Every key this app keeps in localStorage starts with this: the prefs below and the profile cache (net/profile.ts). */
export const STORAGE_PREFIX = 'agent-office';

/** The part of Storage that clearAppStorage uses (tests inject a fake). */
export type StorageLike = Pick<Storage, 'length' | 'key' | 'removeItem'>;

/**
 * Removes this app's keys from a storage and returns them: every key that starts with `agent-office` (the saved
 * settings, the alert preferences and the cached Boss profile). Other sites' keys can't be here (localStorage is per
 * origin), but anything that doesn't start with the prefix is left alone anyway. It touches nothing on the server.
 */
export function clearAppStorage(storage: StorageLike): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && k.startsWith(STORAGE_PREFIX)) keys.push(k);
  }
  for (const k of keys) storage.removeItem(k);
  return keys;
}

/** localStorage that never throws (private windows, blocked storage). */
export const prefs = {
  /** Reset local data (Settings → Privacy): clears every key of this app. Returns how many were removed. */
  clearAll(): number {
    try {
      return clearAppStorage(localStorage).length;
    } catch {
      return 0;
    }
  },
  get<T extends object>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}:${key}`);
      return raw === null ? fallback : ({ ...fallback, ...(JSON.parse(raw) as object) } as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}:${key}`, JSON.stringify(value));
    } catch {
      // storage unavailable: the setting lasts for this page only
    }
  },
};

/** The bit of an element `inertOthers` needs (so it can be tested without a DOM). */
export interface InertTarget {
  inert: boolean;
}

/**
 * Makes everything in `parent` except `keep` inert (not clickable, not focusable, hidden from screen readers) and gives
 * back the function that undoes exactly that: an element that was already inert stays inert. Used by modal dialogs, so
 * the HUD, the Requests panel and the anchored card can't be reached behind one. An earlier dialog is made inert by a
 * later one, and comes back to life when that one closes.
 */
export function inertOthers(parent: { children: ArrayLike<object> }, keep: unknown): () => void {
  const changed: InertTarget[] = [];
  for (const child of Array.from(parent.children) as InertTarget[]) {
    if (child === keep || child.inert) continue;
    child.inert = true;
    changed.push(child);
  }
  return () => {
    for (const c of changed) c.inert = false;
  };
}
