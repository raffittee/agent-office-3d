// The owner's profile on the client (P10-13 part 2): GET/PUT /api/profile, cached in localStorage so the Boss keeps
// its name and look when the server is unreachable. The server owns `ownerId` (a random UUID): the client never sends
// one, and only uses it to derive the Boss's seed (core/boss/boss.ts seedOf).
import { defaultProfile, validateProfile, type Profile } from '../../../shared/profile';

export const PROFILE_CACHE_KEY = 'agent-office:profile';
const URL = '/api/profile';
/** A slow server must not hold the Boss up: after this the cache answers. */
const LOAD_TIMEOUT_MS = 4000;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface ProfileDeps {
  fetch: typeof fetch;
  /** null = no storage (private mode, blocked): the profile lasts for this page only. */
  storage: StorageLike | null;
}

function defaults(): ProfileDeps {
  let storage: StorageLike | null = null;
  try {
    storage = globalThis.localStorage ?? null;
  } catch {
    // access to localStorage can throw (blocked storage)
  }
  return { fetch: (...a: Parameters<typeof fetch>) => globalThis.fetch(...a), storage };
}

function readCache(storage: StorageLike | null): Profile | null {
  try {
    const raw = storage?.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const checked = validateProfile(JSON.parse(raw));
    return checked.ok ? checked.value : null;
  } catch {
    return null;
  }
}

function writeCache(storage: StorageLike | null, p: Profile): void {
  try {
    storage?.setItem(PROFILE_CACHE_KEY, JSON.stringify(p));
  } catch {
    // quota or blocked storage: the server copy is what counts
  }
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined;
}

/**
 * The owner's profile: the server's, else the cached copy, else the defaults (with a 'local' owner). Never rejects.
 * A server file that was corrupt (`repaired: true`, so the defaults) loses to a valid cached copy.
 */
export async function loadProfile(deps: ProfileDeps = defaults()): Promise<Profile> {
  const cached = readCache(deps.storage);
  try {
    const res = await deps.fetch(URL, { method: 'GET', headers: { Accept: 'application/json' }, signal: timeoutSignal(LOAD_TIMEOUT_MS) });
    if (res.ok) {
      const body = (await res.json()) as { profile?: unknown; repaired?: unknown };
      const checked = validateProfile(body?.profile);
      if (checked.ok) {
        if (body.repaired === true && cached) return cached;
        writeCache(deps.storage, checked.value);
        return checked.value;
      }
    }
  } catch {
    // unreachable, timed out or not JSON: fall through to the cache
  }
  return cached ?? defaultProfile('local');
}

/** Saves the name and look (the server keeps its own owner id). Resolves with the stored profile; rejects on failure. */
export async function saveProfile(p: Profile, deps: ProfileDeps = defaults()): Promise<Profile> {
  const res = await deps.fetch(URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ v: p.v, name: p.name, look: p.look }),
  });
  type Reply = { profile?: unknown; error?: unknown } | null;
  let body: Reply;
  try {
    body = (await res.json()) as Reply;
  } catch {
    body = null;
  }
  if (!res.ok) throw new Error(typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`);
  const checked = validateProfile(body?.profile);
  if (!checked.ok) throw new Error(`unexpected reply: ${checked.error}`);
  writeCache(deps.storage, checked.value);
  return checked.value;
}
