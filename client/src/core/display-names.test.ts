import { describe, expect, it } from 'vitest';
import { displayRoomName, displayRoomPath, displayRoomText } from './display-names';

const room = { id: '/home/dev/projects/online-store', name: 'online-store', slot: 2, path: '/home/dev/projects/online-store' };

describe('displayRoomName', () => {
  it('shows the name when names are not hidden', () => {
    expect(displayRoomName(room, false)).toBe('online-store');
  });

  it('hidden: "Room N" from the slot, stable for the same room and different for another', () => {
    expect(displayRoomName(room, true)).toBe('Room 3');
    expect(displayRoomName({ ...room }, true)).toBe(displayRoomName(room, true));
    // the same slot after a reload (a fresh object, even a renamed room) is the same placeholder
    expect(displayRoomName({ ...room, name: 'renamed' }, true)).toBe('Room 3');
    expect(displayRoomName({ ...room, slot: 0 }, true)).toBe('Room 1');
  });

  it('hidden: never contains the original name, however odd it is (Review Focus 2)', () => {
    const names = ['a/b\c', '../../etc/passwd', 'x'.repeat(500), 'C:\Users\Rafi\Documents\Code\secret-project', 'Room 3 ✓', ''];
    for (const name of names) {
      const shown = displayRoomName({ id: `/p/${name}`, name, slot: 4 }, true);
      expect(shown).toBe('Room 5');
      if (name.length > 1 && name !== 'Room 3 ✓') expect(shown).not.toContain(name);
    }
  });

  it('visible: a very long name or one with a path separator comes back unchanged', () => {
    const long = `${'long-'.repeat(60)}/with\separators`;
    expect(displayRoomName({ id: 'x', name: long, slot: 0 }, false)).toBe(long);
  });
});

describe('displayRoomPath', () => {
  it('hides the path, or passes it through', () => {
    expect(displayRoomPath(room.path, true)).toBe('');
    expect(displayRoomPath(room.path, false)).toBe(room.path);
  });
});

describe('displayRoomText', () => {
  it('replaces the room name and path in a notice, and leaves it alone otherwise', () => {
    const text = '👋 Marina arrived in online-store (C)';
    expect(displayRoomText(text, room, true)).toBe('👋 Marina arrived in Room 3 (C)');
    expect(displayRoomText(text, room, false)).toBe(text);
    expect(displayRoomText(text, undefined, true)).toBe(text);
  });

  it('replaces the path before the name, and every occurrence', () => {
    const out = displayRoomText('/home/dev/projects/online-store and online-store', room, true);
    expect(out).toBe('Room 3 and Room 3');
    expect(out).not.toContain('online-store');
  });
});
