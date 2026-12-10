// The owner's profile (P10-13): types, defaults and the validator shared by the server and the client.
import { describe, expect, it } from 'vitest';
import { BOSS_BODIES, HAIR_STYLE_COUNTS, NAME_MAX, PROFILE_MAX_BYTES, defaultProfile, validateProfile, type Profile } from './profile';

const OWNER = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const valid = (): Profile => ({ v: 1, ownerId: OWNER, name: 'Rafi', look: { body: 'm', skin: 2, hair: 1, hairColor: '#3a2a1c', outfit: '#2f6fb0', accessory: 0 } });

describe('defaultProfile', () => {
  it('is named Boss, keeps the owner id and is valid', () => {
    const p = defaultProfile(OWNER);
    expect(p.name).toBe('Boss');
    expect(p.ownerId).toBe(OWNER);
    expect(validateProfile(p)).toEqual({ ok: true, value: p });
    expect(JSON.stringify(p).length).toBeLessThan(PROFILE_MAX_BYTES);
  });
});

describe('validateProfile', () => {
  it('accepts a valid profile and trims the name', () => {
    expect(validateProfile(valid())).toEqual({ ok: true, value: valid() });
    expect(validateProfile({ ...valid(), name: '  Rafi ' })).toEqual({ ok: true, value: valid() });
    expect(validateProfile({ ...valid(), name: 'x'.repeat(NAME_MAX) }).ok).toBe(true);
  });

  it.each<[string, unknown]>([
    ['not an object', 'Boss'],
    ['an array', [valid()]],
    ['null', null],
    ['an unknown v', { ...valid(), v: 2 }],
    ['a missing name', (({ name: _n, ...rest }) => rest)(valid())],
    ['a blank name', { ...valid(), name: '   ' }],
    ['a name over 32 characters', { ...valid(), name: 'x'.repeat(NAME_MAX + 1) }],
    ['a name with control characters', { ...valid(), name: 'Ra\nfi' }],
    ['a non-string name', { ...valid(), name: 42 }],
    ['a name that is only zero-width characters', { ...valid(), name: '​​' }],
    ['a name that is only a byte order mark', { ...valid(), name: '﻿' }],
    ['a name with a zero-width space inside', { ...valid(), name: 'Ra​fi' }],
    ['a name with a bidi override (RTL trick)', { ...valid(), name: 'Rafi‮txt' }],
    ['a name with a bidi isolate', { ...valid(), name: '⁦Rafi⁩' }],
    ['a name with a left-to-right mark', { ...valid(), name: 'Rafi‎' }],
    ['an ownerId containing @', { ...valid(), ownerId: 'me@example.com' }],
    ['an ownerId that is not a UUID', { ...valid(), ownerId: 'abc' }],
    ['a missing look', (({ look: _l, ...rest }) => rest)(valid())],
    ['a non-hex hair colour', { ...valid(), look: { ...valid().look, hairColor: 'red' } }],
    ['a short hex outfit colour', { ...valid(), look: { ...valid().look, outfit: '#abc' } }],
    ['a negative index', { ...valid(), look: { ...valid().look, skin: -1 } }],
    ['a fractional index', { ...valid(), look: { ...valid().look, hair: 1.5 } }],
    ['a huge index', { ...valid(), look: { ...valid().look, accessory: 1e9 } }],
    ['a skin past the eight tones', { ...valid(), look: { ...valid().look, skin: 8 } }],
    ['a hair style past the four styles', { ...valid(), look: { ...valid().look, hair: 4 } }],
    ['an accessory (there are none)', { ...valid(), look: { ...valid().look, accessory: 1 } }],
    ['an unknown top-level field', { ...valid(), email: 'me@example.com' }],
    ['an unknown look field', { ...valid(), look: { ...valid().look, hat: 1 } }],
  ])('rejects %s', (_label, input) => {
    const r = validateProfile(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toEqual(expect.any(String));
  });

  it('accepts every hair style 0 to 3 (the four male models, P10-30)', () => {
    for (const hair of [0, 1, 2, 3]) expect(validateProfile({ ...valid(), look: { ...valid().look, hair } }).ok, `hair ${hair}`).toBe(true);
  });

  describe('the Boss body (P10-35)', () => {
    const withLook = (look: Record<string, unknown>) => ({ ...valid(), look });
    const { body: _body, ...legacyLook } = valid().look;

    it('the default Boss is the male body, and there are exactly two bodies', () => {
      expect(defaultProfile(OWNER).look.body).toBe('m');
      expect([...BOSS_BODIES]).toEqual(['m', 'f']);
    });

    it('a profile saved before the field existed reads as the male body (migration), and the rest is kept', () => {
      const r = validateProfile(withLook(legacyLook));
      expect(r.ok && r.value).toEqual(valid());
      expect(r.ok && r.value.look.body).toBe('m');
    });

    it('accepts either body and keeps it', () => {
      for (const body of ['m', 'f'] as const) {
        const r = validateProfile(withLook({ ...legacyLook, body, hair: 0 }));
        expect(r.ok && r.value.look.body, body).toBe(body);
      }
    });

    it.each<[string, unknown]>([
      ['an unknown body', 'x'],
      ['an upper-case body', 'M'],
      ['a number', 1],
      ['null', null],
      ['an empty string', ''],
      ['an object', { is: 'f' }],
    ])('rejects %s as the body', (_label, body) => {
      const r = validateProfile(withLook({ ...legacyLook, body }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/look\.body/);
    });

    it('a hair style is the body\'s own: the female Boss has three, the male four', () => {
      expect(HAIR_STYLE_COUNTS).toEqual({ m: 4, f: 3 });
      for (const hair of [0, 1, 2]) expect(validateProfile(withLook({ ...legacyLook, body: 'f', hair })).ok, `f ${hair}`).toBe(true);
      const r = validateProfile(withLook({ ...legacyLook, body: 'f', hair: 3 }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/look\.hair .* 0 to 2/);
      // the same index 3 is a valid male style, and a legacy look (no body) is male
      expect(validateProfile(withLook({ ...legacyLook, body: 'm', hair: 3 })).ok).toBe(true);
      expect(validateProfile(withLook({ ...legacyLook, hair: 3 })).ok).toBe(true);
    });

    it('stays strict about unknown look fields', () => {
      expect(validateProfile(withLook({ ...legacyLook, body: 'f', hat: 1 })).ok).toBe(false);
    });
  });

  it('does not let __proto__ through', () => {
    const r = validateProfile(JSON.parse(`{"v":1,"ownerId":"${OWNER}","name":"x","look":${JSON.stringify(valid().look)},"__proto__":{"polluted":1}}`));
    expect(r.ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('returns a fresh object, not the input', () => {
    const input = valid();
    const r = validateProfile(input);
    expect(r.ok && r.value).not.toBe(input);
    expect(r.ok && r.value.look).not.toBe(input.look);
  });
});
