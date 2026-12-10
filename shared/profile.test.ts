// The owner's profile (P10-13): types, defaults and the validator shared by the server and the client.
import { describe, expect, it } from 'vitest';
import { NAME_MAX, PROFILE_MAX_BYTES, defaultProfile, validateProfile, type Profile } from './profile';

const OWNER = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const valid = (): Profile => ({ v: 1, ownerId: OWNER, name: 'Rafi', look: { skin: 2, hair: 1, hairColor: '#3a2a1c', outfit: '#2f6fb0', accessory: 0 } });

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
