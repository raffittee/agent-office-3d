import { describe, expect, it } from 'vitest';
import { PROFILE_CACHE_KEY } from '../net/profile';
import { clearAppStorage, STORAGE_PREFIX } from './dom';

/** A Storage with the three methods clearAppStorage uses, in insertion order like the real one. */
function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('clearAppStorage (Reset local data)', () => {
  it('removes every key that starts with agent-office, the profile cache included, and nothing else', () => {
    const s = fakeStorage({
      'agent-office:world': '{}',
      'agent-office:alerts': '{}',
      [PROFILE_CACHE_KEY]: '{}',
      'agent-office-future': '1',
      'something-else': 'keep',
      theme: 'keep',
    });
    const removed = clearAppStorage(s);
    expect(removed.sort()).toEqual(['agent-office-future', 'agent-office:alerts', 'agent-office:world', PROFILE_CACHE_KEY].sort());
    expect([...s.map.keys()].sort()).toEqual(['something-else', 'theme']);
  });

  it('does nothing to an empty storage, and the profile cache key sits under the prefix', () => {
    expect(clearAppStorage(fakeStorage({}))).toEqual([]);
    expect(PROFILE_CACHE_KEY.startsWith(STORAGE_PREFIX)).toBe(true);
  });
});
