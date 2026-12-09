// The reserved "needs you" hue (P10-02, design R11) against the real provider badges: the adapters' own colours (the
// demo list mirrors them, but the adapters are what a live office shows) and every built-in theme accent.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_PROVIDERS } from '../shared/demo/simulator';
import { ALERT_HUE, ALERT_MIN_DELTA_E, deltaE } from '../client/src/ui/tokens';
import { checkPacks } from '../scripts/themes/check';

function adapterColors(): Map<string, string> {
  const out = new Map<string, string>();
  const root = 'server/adapters';
  const files = ['demo.ts', ...readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(d.name, 'adapter.ts'))];
  for (const f of files) {
    let src: string;
    try {
      src = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    const m = /readonly color = '(#[0-9a-fA-F]{6})'/.exec(src);
    if (m) out.set(f, m[1]!);
  }
  return out;
}

describe('the "needs you" hue vs provider badges', () => {
  it('every adapter has a badge colour, mirrored by the demo list', () => {
    const colors = adapterColors();
    expect(colors.size).toBeGreaterThanOrEqual(4);
    const demo = new Set(DEMO_PROVIDERS.map((p) => p.color.toLowerCase()));
    for (const [f, c] of colors) expect(demo.has(c.toLowerCase()), f).toBe(true);
  });

  it(`is at least ΔE ${ALERT_MIN_DELTA_E} from every adapter badge`, () => {
    for (const [f, c] of adapterColors()) expect(deltaE(ALERT_HUE, c), `${f} ${c}`).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
  });

  it('every built-in theme passes the same rule (theme:check)', () => {
    for (const r of checkPacks()) expect(r.problems.filter((p) => /needs you/.test(p)), r.dir).toEqual([]);
  });
});
