import { describe, expect, it } from 'vitest';
import { isTypingTarget, nextWaiting, routeKey, type KeyCtx } from './input-router';

const idle: KeyCtx = { typing: false, modifier: false, dialogOpen: false, cardOpen: false, walkMode: false, ambient: false, selection: false };
const ctx = (o: Partial<KeyCtx> = {}): KeyCtx => ({ ...idle, ...o });

describe('routeKey: Escape closes exactly one layer, top first', () => {
  const layers = ['dialogOpen', 'cardOpen', 'walkMode', 'ambient', 'selection'] as const;
  const actions = ['close-dialog', 'close-card', 'exit-walk', 'exit-ambient', 'deselect'] as const;
  // every combination of the five layers, with and without typing (Escape is routed even while typing)
  for (let mask = 0; mask < 64; mask++) {
    const c = ctx({
      dialogOpen: !!(mask & 1),
      cardOpen: !!(mask & 2),
      walkMode: !!(mask & 4),
      ambient: !!(mask & 8),
      selection: !!(mask & 16),
      typing: !!(mask & 32),
    });
    const first = layers.findIndex((l) => c[l]);
    const want = first < 0 ? 'camera-escape' : actions[first];
    it(`${JSON.stringify(c)} → ${want}`, () => {
      expect(routeKey('Escape', c)).toEqual({ do: want });
    });
  }

  it('is routed with a modifier held too', () => {
    expect(routeKey('Escape', ctx({ modifier: true, selection: true }))).toEqual({ do: 'deselect' });
  });
});

describe('routeKey: shortcuts', () => {
  it.each([
    ['/', 'focus-search'],
    ['?', 'help'],
    [',', 'settings'],
    ['n', 'toggle-names'],
    ['N', 'toggle-names'],
    ['b', 'cycle-bubbles'],
    ['B', 'cycle-bubbles'],
    ['j', 'next-waiting'],
    ['J', 'next-waiting'],
    ['l', 'toggle-sidebar'],
    ['L', 'toggle-sidebar'],
    ['g', 'toggle-walk'],
    ['G', 'toggle-walk'],
    ['h', 'toggle-ambient'],
    ['H', 'toggle-ambient'],
  ])('%s → %s', (key, want) => {
    expect(routeKey(key, idle)).toEqual({ do: want });
  });

  it.each([
    ['w', 'w'],
    ['W', 'w'], // Caps Lock or Shift
    ['a', 'a'],
    ['S', 's'],
    ['d', 'd'],
    ['Q', 'q'],
    ['e', 'e'],
    ['F', 'f'],
    ['+', '+'],
    ['=', '='],
    ['-', '-'],
    ['ArrowLeft', 'ArrowLeft'],
    ['ArrowRight', 'ArrowRight'],
    ['ArrowUp', 'ArrowUp'],
    ['ArrowDown', 'ArrowDown'],
  ])('%s → camera %s', (key, cam) => {
    expect(routeKey(key, idle)).toEqual({ do: 'camera', key: cam });
  });

  it('camera keys still work with a selection, a card or walk mode', () => {
    expect(routeKey('w', ctx({ selection: true, cardOpen: true }))).toEqual({ do: 'camera', key: 'w' });
  });

  it('leaves unknown keys alone', () => {
    for (const k of ['x', 'Enter', ' ', 'Tab', 'F5', 'Shift', 'ArrowLeftish']) expect(routeKey(k, idle)).toEqual({ do: 'none' });
  });
});

describe('routeKey: only Escape gets through while typing, with a modifier, or under a dialog', () => {
  it("'w' while typing → none", () => {
    expect(routeKey('w', ctx({ typing: true }))).toEqual({ do: 'none' });
  });
  it("'h' while typing, or with a dialog open → none (AC7)", () => {
    expect(routeKey('h', ctx({ typing: true }))).toEqual({ do: 'none' });
    expect(routeKey('H', ctx({ typing: true }))).toEqual({ do: 'none' });
    expect(routeKey('h', ctx({ dialogOpen: true }))).toEqual({ do: 'none' });
  });
  it("'j' with a modifier → none", () => {
    expect(routeKey('j', ctx({ modifier: true }))).toEqual({ do: 'none' });
  });
  it('nothing but Escape reaches the office while a dialog is open (AC7)', () => {
    for (const k of ['w', 'W', 'g', 'h', 'n', 'b', 'j', 'l', '?', ',', '/', 'ArrowUp']) expect(routeKey(k, ctx({ dialogOpen: true }))).toEqual({ do: 'none' });
  });
  it('typing a capital or a symbol in a field triggers nothing', () => {
    for (const k of ['N', 'G', 'H', '?', '/', '+']) expect(routeKey(k, ctx({ typing: true }))).toEqual({ do: 'none' });
  });
});

describe('isTypingTarget', () => {
  const fake = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as Element;
  it.each(['INPUT', 'SELECT', 'TEXTAREA'])('%s → true', (tag) => {
    expect(isTypingTarget(fake(tag))).toBe(true);
  });
  it('a contenteditable element → true', () => {
    expect(isTypingTarget(fake('DIV', true))).toBe(true);
  });
  it('anything else → false', () => {
    expect(isTypingTarget(fake('DIV'))).toBe(false);
    expect(isTypingTarget(fake('CANVAS'))).toBe(false);
    expect(isTypingTarget(fake('BUTTON'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('nextWaiting', () => {
  const list = [
    { id: 'a', status: 'working' },
    { id: 'b', status: 'waiting' },
    { id: 'c', status: 'idle' },
    { id: 'd', status: 'waiting' },
  ];
  it('picks the first waiting agent when nothing is selected', () => {
    expect(nextWaiting(list, null)).toBe('b');
  });
  it('picks the next one after the selection, in list order', () => {
    expect(nextWaiting(list, 'b')).toBe('d');
    expect(nextWaiting(list, 'c')).toBe('d');
  });
  it('wraps around', () => {
    expect(nextWaiting(list, 'd')).toBe('b');
  });
  it('stays on the only waiting agent', () => {
    expect(nextWaiting([{ id: 'x', status: 'waiting' }], 'x')).toBe('x');
  });
  it('starts from the top when the selection is not in the list', () => {
    expect(nextWaiting(list, 'gone')).toBe('b');
  });
  it('returns null when nobody is waiting', () => {
    expect(nextWaiting([{ id: 'a', status: 'idle' }], null)).toBeNull();
    expect(nextWaiting([], 'a')).toBeNull();
  });
});
