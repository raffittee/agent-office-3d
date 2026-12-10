// The owner's profile on the server (P10-13): ProfileStore (<dataDir>/profile.json) and GET/PUT /api/profile behind the
// edge guard (spec R10, AC4).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultProfile, type Profile } from '../../shared/profile';
import { Office } from '../../shared/model/office';
import { createApiHandler } from '../http/app';
import { createRequestGuard } from '../http/guard';
import { Hub } from '../http/sse';
import { setQuiet } from '../log';
import { NameStore } from '../model/names';
import { DataFolderError, ProfileStore } from '../profile';
import { tempDir } from './helpers';

setQuiet(true);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OTHER = '11111111-2222-4333-8444-555555555555';
const look = { body: 'm' as const, skin: 1, hair: 2, hairColor: '#112233', outfit: '#445566', accessory: 0 };

describe('ProfileStore', () => {
  let tmp: ReturnType<typeof tempDir>;
  beforeEach(() => {
    tmp = tempDir();
  });
  afterEach(() => tmp.cleanup());

  it('creates the file with a random UUID ownerId on first read, once', () => {
    const dir = join(tmp.dir, 'nested', 'data');
    const store = new ProfileStore(dir);
    const first = store.read();
    expect(first.repaired).toBe(false);
    expect(first.profile).toEqual(defaultProfile(first.profile.ownerId));
    expect(first.profile.ownerId).toMatch(UUID);
    const onDisk = JSON.parse(readFileSync(join(dir, 'profile.json'), 'utf8')) as Profile;
    expect(onDisk).toEqual(first.profile);
    // The second read (even from a new store) finds the same owner.
    expect(new ProfileStore(dir).read()).toEqual({ profile: first.profile, repaired: false });
  });

  it('a different data dir gets a different owner id', () => {
    const a = new ProfileStore(join(tmp.dir, 'a')).read().profile.ownerId;
    const b = new ProfileStore(join(tmp.dir, 'b')).read().profile.ownerId;
    expect(a).not.toBe(b);
  });

  it.each([
    ['bad JSON', '{"v":1,'],
    ['an unknown field', JSON.stringify({ v: 1, ownerId: OTHER, name: 'Rafi', look, email: 'me@example.com' })],
    ['an over-long name', JSON.stringify({ v: 1, ownerId: OTHER, name: 'x'.repeat(33), look })],
    ['a JSON array', '[]'],
    ['an oversized file', JSON.stringify({ v: 1, ownerId: OTHER, name: 'Rafi', look, pad: 'x'.repeat(10_000) })],
  ])('a corrupt file (%s) yields the defaults and repaired: true, and is left alone', (_label, content) => {
    const file = join(tmp.dir, 'profile.json');
    writeFileSync(file, content);
    const store = new ProfileStore(tmp.dir);
    const { profile, repaired } = store.read();
    expect(repaired).toBe(true);
    expect(profile).toEqual(defaultProfile(profile.ownerId));
    expect(profile.ownerId).toMatch(UUID);
    // The owner id stays stable while the file is broken, and the hand-edited file isn't overwritten by a read.
    expect(store.read().profile.ownerId).toBe(profile.ownerId);
    expect(readFileSync(file, 'utf8')).toBe(content);
  });

  it('a profile.json from before the Boss had a body (P10-35) reads as the male body, not as corrupt, and is not rewritten', () => {
    const { body: _b, ...legacy } = look;
    const content = JSON.stringify({ v: 1, ownerId: OTHER, name: 'Rafi', look: legacy });
    writeFileSync(join(tmp.dir, 'profile.json'), content);
    const store = new ProfileStore(tmp.dir);
    expect(store.read()).toEqual({ profile: { v: 1, ownerId: OTHER, name: 'Rafi', look: { ...look, body: 'm' } }, repaired: false });
    expect(readFileSync(join(tmp.dir, 'profile.json'), 'utf8')).toBe(content);
    // the next save writes the field
    store.write({ ...store.read().profile, name: 'Rafi 2' });
    expect(JSON.parse(readFileSync(join(tmp.dir, 'profile.json'), 'utf8')).look.body).toBe('m');
  });

  it('a stored female Boss survives a restart; a female hair past her three styles reads as corrupt', () => {
    const store = new ProfileStore(tmp.dir);
    const { profile } = store.read();
    const female = { ...profile, name: 'Rafi', look: { ...look, body: 'f' as const, hair: 2 } };
    store.write(female);
    expect(new ProfileStore(tmp.dir).read()).toEqual({ profile: female, repaired: false });
    writeFileSync(join(tmp.dir, 'profile.json'), JSON.stringify({ ...female, look: { ...female.look, hair: 3 } }));
    expect(new ProfileStore(tmp.dir).read().repaired).toBe(true);
  });

  it('a corrupt file keeps its valid ownerId', () => {
    writeFileSync(join(tmp.dir, 'profile.json'), JSON.stringify({ v: 1, ownerId: OTHER, name: '', look }));
    expect(new ProfileStore(tmp.dir).read()).toEqual({ profile: defaultProfile(OTHER), repaired: true });
  });

  it('a corrupt file never keeps an email as ownerId', () => {
    writeFileSync(join(tmp.dir, 'profile.json'), JSON.stringify({ v: 1, ownerId: 'me@example.com', name: 'Rafi', look }));
    const { profile } = new ProfileStore(tmp.dir).read();
    expect(profile.ownerId).toMatch(UUID);
  });

  it('an unwritable data folder: read degrades to the defaults with a stable in-memory owner (no throw)', () => {
    // a plain file where the data directory should be: mkdir and the write both fail (ENOTDIR / EEXIST)
    const blocker = join(tmp.dir, 'not-a-dir');
    writeFileSync(blocker, 'x');
    const store = new ProfileStore(join(blocker, 'data'));
    const first = store.read();
    expect(first.repaired).toBe(true);
    expect(first.profile).toEqual(defaultProfile(first.profile.ownerId));
    expect(first.profile.ownerId).toMatch(UUID);
    expect(store.read().profile.ownerId).toBe(first.profile.ownerId);
    expect(() => store.write({ ...first.profile, name: 'Rafi' })).toThrow(DataFolderError);
  });

  it('a corrupt file logs its warning once, not on every read', () => {
    writeFileSync(join(tmp.dir, 'profile.json'), '{not json');
    setQuiet(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const store = new ProfileStore(tmp.dir);
      store.read();
      store.read();
      new ProfileStore(tmp.dir).read();
      expect(warn).toHaveBeenCalledTimes(1);
      // fixed, then broken again: the new problem is worth a line
      store.write({ ...defaultProfile(OTHER), name: 'Rafi' });
      writeFileSync(join(tmp.dir, 'profile.json'), '{not json again');
      store.read();
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
      setQuiet(true);
    }
  });

  it('write is atomic: the file is replaced and no .tmp is left behind', () => {
    const store = new ProfileStore(tmp.dir);
    const { profile } = store.read();
    const next: Profile = { ...profile, name: 'Rafi', look };
    store.write(next);
    expect(store.read()).toEqual({ profile: next, repaired: false });
    expect(readdirSync(tmp.dir)).toEqual(['profile.json']);
  });

  it('write creates the data dir', () => {
    const dir = join(tmp.dir, 'new', 'dir');
    new ProfileStore(dir).write({ ...defaultProfile(OTHER), name: 'Rafi' });
    expect(JSON.parse(readFileSync(join(dir, 'profile.json'), 'utf8'))).toMatchObject({ ownerId: OTHER, name: 'Rafi' });
  });

  it('write refuses an invalid profile and leaves the file unchanged', () => {
    const store = new ProfileStore(tmp.dir);
    store.read();
    const before = readFileSync(join(tmp.dir, 'profile.json'), 'utf8');
    expect(() => store.write({ ...defaultProfile(OTHER), ownerId: 'me@example.com' })).toThrow();
    expect(readFileSync(join(tmp.dir, 'profile.json'), 'utf8')).toBe(before);
    expect(readdirSync(tmp.dir)).toEqual(['profile.json']);
  });

  it('two writers: last write wins and the file is always whole', () => {
    const a = new ProfileStore(tmp.dir);
    const b = new ProfileStore(tmp.dir);
    const owner = a.read().profile.ownerId;
    for (let i = 0; i < 20; i++) {
      a.write({ ...defaultProfile(owner), name: `A${i}` });
      b.write({ ...defaultProfile(owner), name: `B${i}` });
      expect(a.read()).toEqual({ profile: { ...defaultProfile(owner), name: `B${i}` }, repaired: false });
    }
    expect(readdirSync(tmp.dir)).toEqual(['profile.json']);
  });
});

describe('/api/profile', () => {
  let tmp: ReturnType<typeof tempDir>;
  let server: http.Server;
  let hub: Hub;
  let port: number;
  let store: ProfileStore;
  const file = () => join(tmp.dir, 'profile.json');

  beforeEach(async () => {
    tmp = tempDir();
    store = new ProfileStore(tmp.dir);
    const office = new Office({ names: new NameStore(null), version: '9.9.9', startedAt: Date.now() });
    hub = new Hub(office, { throttleMs: 10 });
    hub.start();
    const api = createApiHandler({ office, hub, version: '9.9.9', sources: () => [], providers: () => [], profile: store });
    const guard = createRequestGuard();
    server = http.createServer((req, res) => {
      if (guard(req, res)) return;
      if (!api(req, res, new URL(req.url ?? '/', 'http://x'))) res.writeHead(404).end();
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(async () => {
    hub.stop();
    server.closeAllConnections();
    await new Promise<void>((ok) => server.close(() => ok()));
    tmp.cleanup();
  });

  function request(method: string, body?: string, headers: Record<string, string> = { 'Content-Type': 'application/json' }): Promise<{ status: number; json: unknown; headers: http.IncomingHttpHeaders }> {
    return new Promise((ok, fail) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/profile', method, agent: false, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (text += c));
        res.on('end', () => {
          let json: unknown = text;
          try {
            json = JSON.parse(text);
          } catch {
            /* plain-text answer from the guard */
          }
          ok({ status: res.statusCode ?? 0, json, headers: res.headers });
        });
      });
      req.on('error', fail);
      req.end(body);
    });
  }
  const current = () => readFileSync(file(), 'utf8');

  it('GET returns the profile, creating it on first use', async () => {
    const res = await request('GET', undefined, {});
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { profile, repaired } = res.json as { profile: Profile; repaired: boolean };
    expect(repaired).toBe(false);
    expect(profile.name).toBe('Boss');
    expect(profile.ownerId).toMatch(UUID);
    expect(JSON.parse(current())).toEqual(profile);
  });

  it('GET on a corrupt file returns the defaults with repaired: true', async () => {
    writeFileSync(file(), '{not json');
    const res = await request('GET', undefined, {});
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ repaired: true, profile: { name: 'Boss' } });
  });

  it('PUT when the data folder is not writable gets 503 with a clear message, and GET still answers', async () => {
    // a directory where profile.json should be: it can neither be read nor replaced
    mkdirSync(file());
    const res0 = await request('GET', undefined, {});
    expect(res0.status).toBe(200);
    const { profile } = res0.json as { profile: Profile };
    const res = await request('PUT', JSON.stringify({ ...profile, name: 'Rafi' }));
    expect(res.status).toBe(503);
    expect(res.json).toEqual({ error: "the data folder isn't writable" });
  });

  it('a valid PUT returns 200 and updates the file', async () => {
    const { profile } = store.read();
    const next = { ...profile, name: 'Rafi', look };
    const res = await request('PUT', JSON.stringify(next));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ profile: next });
    expect(JSON.parse(current())).toEqual(next);
    expect(readdirSync(tmp.dir)).toEqual(['profile.json']);
  });

  it('a PUT with the female body is stored and served back; an old client that omits the body means male (P10-35)', async () => {
    const { profile } = store.read();
    const female = { ...profile, name: 'Rafi', look: { ...look, body: 'f' as const, hair: 1 } };
    const res = await request('PUT', JSON.stringify(female));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ profile: female });
    expect((await request('GET', undefined, {})).json).toMatchObject({ profile: { look: { body: 'f', hair: 1 } }, repaired: false });
    const { body: _b, ...oldLook } = female.look;
    const res2 = await request('PUT', JSON.stringify({ v: 1, name: 'Rafi', look: oldLook }));
    expect(res2.status).toBe(200);
    expect(JSON.parse(current()).look.body).toBe('m');
  });

  it('a PUT changing ownerId keeps the stored one (and may omit it)', async () => {
    const { profile } = store.read();
    const res = await request('PUT', JSON.stringify({ ...profile, ownerId: OTHER, name: 'Rafi' }));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ profile: { ...profile, name: 'Rafi' } });
    expect(JSON.parse(current()).ownerId).toBe(profile.ownerId);
    const { ownerId: _o, ...withoutOwner } = { ...profile, name: 'Rafi 2' };
    const res2 = await request('PUT', JSON.stringify(withoutOwner));
    expect(res2.status).toBe(200);
    expect(JSON.parse(current())).toEqual({ ...profile, name: 'Rafi 2' });
  });

  it('a PUT never stores an email as ownerId (AC4)', async () => {
    const { profile } = store.read();
    const res = await request('PUT', JSON.stringify({ ...profile, ownerId: 'me@example.com' }));
    expect(res.status).toBe(200);
    expect(current()).not.toContain('@');
    expect(JSON.parse(current()).ownerId).toBe(profile.ownerId);
  });

  it.each([
    ['bad JSON', '{"v":1,'],
    ['an empty body', ''],
    ['a name over 32 characters', JSON.stringify({ v: 1, name: 'x'.repeat(33), look })],
    ['a non-hex colour', JSON.stringify({ v: 1, name: 'Rafi', look: { ...look, outfit: 'blue' } })],
    ['an unknown field', JSON.stringify({ v: 1, name: 'Rafi', look, email: 'me@example.com' })],
    ['an unknown body', JSON.stringify({ v: 1, name: 'Rafi', look: { ...look, body: 'x' } })],
    ['a female hair style that does not exist', JSON.stringify({ v: 1, name: 'Rafi', look: { ...look, body: 'f', hair: 3 } })],
    ['an array', '[]'],
    ['a name with a zero-width space', JSON.stringify({ v: 1, name: 'Ra​fi', look })],
    ['a name that is only zero-width characters', JSON.stringify({ v: 1, name: '​​', look })],
  ])('an invalid PUT (%s) gets 400 and the file is unchanged (AC4)', async (_label, body) => {
    store.read();
    const before = current();
    const res = await request('PUT', body);
    expect(res.status).toBe(400);
    expect(res.json).toEqual({ error: expect.any(String) });
    expect(current()).toBe(before);
  });

  it('a 5000-byte body gets 413 and the file is unchanged (AC4)', async () => {
    const { profile } = store.read();
    const before = current();
    const body = JSON.stringify({ ...profile, name: 'x', pad: ' '.repeat(5000) }).slice(0, 5000);
    expect(Buffer.byteLength(body)).toBe(5000);
    const res = await request('PUT', body);
    expect(res.status).toBe(413);
    expect(current()).toBe(before);
  });

  it('a chunked body over 4 KB (no Content-Length) gets 413 and the file is unchanged', async () => {
    store.read();
    const before = current();
    const status = await new Promise<number>((ok, fail) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/profile', method: 'PUT', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => {
        res.resume();
        res.on('end', () => ok(res.statusCode ?? 0));
      });
      req.on('error', fail);
      for (let i = 0; i < 5; i++) req.write(' '.repeat(1000));
      req.end('{}');
    });
    expect(status).toBe(413);
    expect(current()).toBe(before);
  });

  it('Content-Type: text/plain gets the guard\'s 415 and the file is unchanged', async () => {
    const { profile } = store.read();
    const before = current();
    const res = await request('PUT', JSON.stringify({ ...profile, name: 'Rafi' }), { 'Content-Type': 'text/plain' });
    expect(res.status).toBe(415);
    expect(current()).toBe(before);
  });

  it('a cross-origin Origin gets 403 and the file is unchanged (AC4)', async () => {
    const { profile } = store.read();
    const before = current();
    const body = JSON.stringify({ ...profile, name: 'Evil' });
    expect((await request('PUT', body, { 'Content-Type': 'application/json', Origin: 'http://attacker.example' })).status).toBe(403);
    expect((await request('PUT', body, { 'Content-Type': 'application/json', Origin: 'null' })).status).toBe(403);
    expect(current()).toBe(before);
    // Same origin passes.
    expect((await request('PUT', body, { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` })).status).toBe(200);
  });

  it('other methods get 405 with Allow', async () => {
    store.read();
    const before = current();
    for (const method of ['POST', 'DELETE', 'PATCH']) {
      const res = await request(method, '{}');
      expect(res.status).toBe(405);
      expect(res.headers.allow).toBe('GET, HEAD, PUT');
    }
    expect(current()).toBe(before);
  });

  it('works without interactive mode (a plain route, not an action)', async () => {
    // The handler above has no `actions`: the interactive features are off.
    expect((await request('GET', undefined, {})).status).toBe(200);
  });

  it('is a 404 when no store is wired', async () => {
    const office = new Office({ names: new NameStore(null), version: '9.9.9', startedAt: Date.now() });
    const h = new Hub(office);
    const api = createApiHandler({ office, hub: h, version: '9.9.9', sources: () => [], providers: () => [] });
    const s = http.createServer((req, res) => void api(req, res, new URL(req.url ?? '/', 'http://x')));
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/api/profile`);
    expect(res.status).toBe(404);
    s.closeAllConnections();
    await new Promise<void>((ok) => s.close(() => ok()));
  });

  it('wiring the store writes nothing until the first request', () => {
    expect(existsSync(file())).toBe(false);
  });
});
