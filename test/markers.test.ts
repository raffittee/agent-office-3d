// Marker visibility (P10-22, docs/spikes/boss-occlusion.md): status markers are DOM labels in #labels, painted above
// the WebGL canvas, so no 3D geometry (the Boss included) can ever cover them. This guards the page structure that
// claim rests on: both layers are fixed, #labels comes after #world, and neither sets a z-index that could swap them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('status markers stay above the 3D canvas', () => {
  it('#labels follows #world in the page, and the CSS keeps the paint order', () => {
    const html = readFileSync(join(root, 'client/index.html'), 'utf8');
    const world = html.indexOf('id="world"');
    const labels = html.indexOf('id="labels"');
    expect(world).toBeGreaterThan(-1);
    expect(labels).toBeGreaterThan(world);
    const css = readFileSync(join(root, 'client/src/styles.css'), 'utf8');
    for (const id of ['#world', '#labels']) {
      const block = css.slice(css.indexOf(`${id} {`), css.indexOf('}', css.indexOf(`${id} {`)));
      expect(block, id).toContain('position: fixed');
      expect(block, id).not.toContain('z-index');
    }
  });
});
