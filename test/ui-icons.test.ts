// The UI's icons against its sources (P10-31): every icon a call site asks for exists, every icon in the set is used, and
// no emoji or pictograph is left in the UI chrome. The set itself is checked in client/src/ui/icons.test.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ICONS, type IconName } from '../client/src/ui/icon-set';

const NAMES = Object.keys(ICONS) as IconName[];
const DIR = new URL('../client/src/ui/', import.meta.url);
const sources = readdirSync(DIR)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'icons.ts' && f !== 'icon-set.ts')
  .map((f) => ({ file: f, text: readFileSync(new URL(f, DIR), 'utf8') }));

describe('icons in the UI', () => {
  /** The first argument of every icon(...) / iconButton(...) / iconText(...) / iconLabelButton(...) call. */
  function usedNames(text: string): string[] {
    const out: string[] = [];
    for (const m of text.matchAll(/\b(?:icon|iconButton|iconText|iconLabelButton)\(([^,)]*)/g)) {
      for (const lit of m[1]!.matchAll(/'([a-z-]+)'/g)) out.push(lit[1]!);
    }
    return out;
  }

  it('every icon a call site asks for exists in the set', () => {
    let calls = 0;
    for (const { file, text } of sources) {
      for (const name of usedNames(text)) {
        calls++;
        expect(NAMES, `${file}: icon "${name}"`).toContain(name);
      }
    }
    expect(calls).toBeGreaterThan(20);
  });

  it('every icon in the set is used somewhere', () => {
    const all = sources.map((s) => s.text).join('\n');
    for (const n of NAMES) expect(all, `unused icon "${n}"`).toContain(`'${n}'`);
  });

  it('no emoji or pictograph is left in the UI chrome', () => {
    // The typographic marks the UI uses as text (· … × ✓ › ° −) are not pictographs. The server's activity icons arrive
    // as data (ActivityDescription.icon), so no source file spells them out.
    const pictograph = /[\u{1F000}-\u{1FAFF}←-⇿⌀-⏿■-◿☀-⛿✀-➿⬀-⯿]/u;
    for (const { file, text } of sources) {
      const code = text.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
      for (const line of code) expect(pictograph.test(line.replaceAll('✓', '')), `${file}: ${line.trim()}`).toBe(false);
    }
  });
});
