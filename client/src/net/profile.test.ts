// The owner's profile on the client (P10-13 part 2): GET/PUT /api/profile with a localStorage cache.
import { describe, expect, it } from 'vitest';
import { defaultProfile, type Profile } from '../../../shared/profile';
import { loadProfile, PROFILE_CACHE_KEY, saveProfile, type ProfileDeps } from './profile';

const OWNER = '6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e0f';
const SERVER: Profile = { v: 1, ownerId: OWNER, name: 'Rafi', look: { body: 'm', skin: 1, hair: 2, hairColor: '#4a3426', outfit: '#5b7f5c', accessory: 0 } };

interface Call {
  url: string;
  init?: RequestInit;
}

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

function deps(respond: (call: Call) => Response | Promise<Response>, storage = fakeStorage()): ProfileDeps & { calls: Call[]; storage: ReturnType<typeof fakeStorage> } {
  const calls: Call[] = [];
  return {
    calls,
    storage,
    fetch: (async (url: string, init?: RequestInit) => {
      const call = { url, init };
      calls.push(call);
      return respond(call);
    }) as unknown as typeof fetch,
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('loadProfile()', () => {
  it('GETs /api/profile, returns the server profile and caches it', async () => {
    const d = deps(() => json(200, { profile: SERVER, repaired: false }));
    expect(await loadProfile(d)).toEqual(SERVER);
    expect(d.calls[0]!.url).toBe('/api/profile');
    expect(d.calls[0]!.init?.method ?? 'GET').toBe('GET');
    expect(JSON.parse(d.storage.m.get(PROFILE_CACHE_KEY)!)).toEqual(SERVER);
  });

  it('falls back to the cache when the server is unreachable', async () => {
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify(SERVER) });
    const d = deps(() => Promise.reject(new TypeError('Failed to fetch')), storage);
    expect(await loadProfile(d)).toEqual(SERVER);
  });

  it('falls back to the cache on an HTTP error or a malformed body', async () => {
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify(SERVER) });
    expect(await loadProfile(deps(() => json(500, { error: 'boom' }), storage))).toEqual(SERVER);
    expect(await loadProfile(deps(() => json(200, { profile: { v: 1, name: 'x' } }), storage))).toEqual(SERVER);
    expect(await loadProfile(deps(() => new Response('<html>', { status: 200 }), storage))).toEqual(SERVER);
  });

  it('prefers the cache over the defaults of a repaired (corrupt) server file', async () => {
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify(SERVER) });
    const d = deps(() => json(200, { profile: defaultProfile(OWNER), repaired: true }), storage);
    expect(await loadProfile(d)).toEqual(SERVER);
  });

  it('uses the defaults with a local owner when there is neither a server nor a cache', async () => {
    const d = deps(() => Promise.reject(new Error('offline')));
    expect(await loadProfile(d)).toEqual(defaultProfile('local'));
  });

  it('ignores a corrupt cache', async () => {
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: '{not json' });
    expect(await loadProfile(deps(() => Promise.reject(new Error('offline')), storage))).toEqual(defaultProfile('local'));
    const bad = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify({ ...SERVER, email: 'a@b.c' }) });
    expect(await loadProfile(deps(() => Promise.reject(new Error('offline')), bad))).toEqual(defaultProfile('local'));
  });

  it('a profile cached before the Boss had a body (P10-35) still loads, as the male body', async () => {
    const { body: _b, ...legacyLook } = SERVER.look;
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify({ ...SERVER, look: legacyLook }) });
    expect(await loadProfile(deps(() => Promise.reject(new Error('offline')), storage))).toEqual(SERVER);
    // and the server's own legacy reply too
    expect(await loadProfile(deps(() => json(200, { profile: { ...SERVER, look: legacyLook }, repaired: false })))).toEqual(SERVER);
  });

  it('keeps a female Boss from the server and from the cache', async () => {
    const female: Profile = { ...SERVER, look: { ...SERVER.look, body: 'f', hair: 1 } };
    expect(await loadProfile(deps(() => json(200, { profile: female, repaired: false })))).toEqual(female);
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify(female) });
    expect(await loadProfile(deps(() => Promise.reject(new Error('offline')), storage))).toEqual(female);
  });

  it('works without storage (private mode)', async () => {
    const d: ProfileDeps = { fetch: (async () => json(200, { profile: SERVER })) as unknown as typeof fetch, storage: null };
    expect(await loadProfile(d)).toEqual(SERVER);
  });
});

describe('saveProfile()', () => {
  it('PUTs JSON without the owner id (the server keeps its own), then caches and returns the saved profile', async () => {
    const d = deps(() => json(200, { profile: SERVER }));
    const saved = await saveProfile({ ...SERVER, ownerId: 'local' }, d);
    expect(saved).toEqual(SERVER);
    const call = d.calls[0]!;
    expect(call.url).toBe('/api/profile');
    expect(call.init?.method).toBe('PUT');
    expect(new Headers(call.init?.headers).get('Content-Type')).toBe('application/json');
    const body = JSON.parse(String(call.init?.body));
    expect(body).toEqual({ v: 1, name: 'Rafi', look: SERVER.look });
    expect(body.ownerId).toBeUndefined();
    expect(JSON.parse(d.storage.m.get(PROFILE_CACHE_KEY)!)).toEqual(SERVER);
  });

  it('sends the body with the look, so the female Boss is saved', async () => {
    const female: Profile = { ...SERVER, look: { ...SERVER.look, body: 'f', hair: 2 } };
    const d = deps(() => json(200, { profile: female }));
    expect(await saveProfile(female, d)).toEqual(female);
    expect(JSON.parse(String(d.calls[0]!.init?.body)).look).toMatchObject({ body: 'f', hair: 2 });
  });

  it("rejects with the server's error message on a 4xx and leaves the cache alone", async () => {
    const storage = fakeStorage({ [PROFILE_CACHE_KEY]: JSON.stringify(SERVER) });
    const d = deps(() => json(400, { error: 'name must be 1 to 32 printable characters' }), storage);
    await expect(saveProfile({ ...SERVER, name: 'x'.repeat(40) }, d)).rejects.toThrow(/name must be/);
    expect(JSON.parse(storage.m.get(PROFILE_CACHE_KEY)!)).toEqual(SERVER);
  });

  it('rejects when the server is unreachable', async () => {
    const d = deps(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(saveProfile(SERVER, d)).rejects.toThrow();
  });

  it('rejects a 2xx whose body is not a valid profile', async () => {
    const d = deps(() => json(200, { profile: { nope: true } }));
    await expect(saveProfile(SERVER, d)).rejects.toThrow();
  });
});
