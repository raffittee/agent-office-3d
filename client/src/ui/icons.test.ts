// The icon set (P10-31): every icon is drawn as valid, themeable SVG. (That the UI only asks for icons that exist, and
// that none is unused, is checked against the sources in test/ui-icons.test.ts.)
import { describe, expect, it } from 'vitest';
import { ICONS, iconMarkup, type IconName } from './icon-set';

const NAMES = Object.keys(ICONS) as IconName[];

describe('the icon set', () => {
  it('has the names the UI is built from', () => {
    expect(NAMES.length).toBeGreaterThanOrEqual(20);
    for (const n of NAMES) expect(n, n).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it.each(NAMES)('%s is well-formed, stroke-based SVG that takes the text colour', (name) => {
    const svg = iconMarkup(name);
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('fill="none"');
    // decoration by default: hidden from screen readers
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toContain('aria-label');
    // only drawing elements, each self-closed, and nothing that could carry script or an external reference
    const body = ICONS[name];
    const tags = [...body.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)];
    expect(tags.length).toBeGreaterThan(0);
    for (const [, close, tag, attrs, selfClose] of tags) {
      expect(close, `${name}: closing tag`).toBe('');
      expect(['path', 'circle', 'rect'], `${name}: <${tag}>`).toContain(tag);
      expect(selfClose, `${name}: <${tag}> self-closes`).toBe('/');
      expect(attrs).not.toMatch(/\b(on\w+|href|style|fill|stroke)=/);
    }
    // path data: commands and numbers only
    for (const m of body.matchAll(/\sd="([^"]*)"/g)) expect(m[1], `${name}: path data`).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+$/);
    // the markup is balanced: removing every element leaves nothing
    expect(body.replace(/<[^>]+>/g, '')).toBe('');
  });

  it('gives a stand-alone icon an accessible name instead of hiding it', () => {
    const svg = iconMarkup('help', { label: 'Help "?"', size: 20 });
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="Help &quot;?&quot;"');
    expect(svg).not.toContain('aria-hidden');
    expect(svg).toContain('width="20"');
  });

  it('rejects an unknown name', () => {
    expect(() => iconMarkup('nope' as IconName)).toThrow(/Unknown icon/);
  });
});

describe('icon() builds the element node by node', () => {
  interface FakeNode {
    tag: string;
    attrs: Record<string, string>;
    kids: FakeNode[];
    setAttribute(k: string, v: string): void;
    append(n: FakeNode): void;
  }
  const fake = (tag: string): FakeNode => ({
    tag,
    attrs: {},
    kids: [],
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    append(n) {
      this.kids.push(n);
    },
  });

  it('gives every icon as many shapes as its markup has, with the same attributes, and hides it from screen readers', async () => {
    const g = globalThis as unknown as { document?: unknown };
    const before = g.document;
    g.document = { createElementNS: (_ns: string, tag: string) => fake(tag) };
    try {
      const { icon } = await import('./icons');
      for (const name of NAMES) {
        const svg = icon(name, { size: 20 }) as unknown as FakeNode;
        const markup = ICONS[name];
        expect(svg.kids.length, name).toBe((markup.match(/<[a-z]+\s/g) ?? []).length);
        const attrCount = svg.kids.reduce((n, k) => n + Object.keys(k.attrs).length, 0);
        expect(attrCount, name).toBe((markup.match(/\s[a-z-]+="/g) ?? []).length);
        expect(svg.attrs).toMatchObject({ width: '20', height: '20', stroke: 'currentColor', 'aria-hidden': 'true' });
      }
      const named = icon('help', { label: 'Help' }) as unknown as FakeNode;
      expect(named.attrs).toMatchObject({ role: 'img', 'aria-label': 'Help' });
      expect(named.attrs['aria-hidden']).toBeUndefined();
    } finally {
      g.document = before;
    }
  });
});
