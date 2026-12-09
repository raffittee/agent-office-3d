// Tiny DOM helpers for the panels.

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
