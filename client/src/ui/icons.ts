// The icon element (P10-31). The set and its markup are in icon-set.ts (pure, so Node can import it); this file adds the
// one function that needs a browser. See icon-set.ts for what is and isn't an icon here.
import { ICONS, SVG_NS, type IconName, type IconOptions } from './icon-set';

export { ICONS, iconMarkup, type IconName, type IconOptions } from './icon-set';

/** One drawing element of an icon body: `<path d="..."/>`, `<circle cx=".." cy=".." r=".."/>`, `<rect .../>`. */
const SHAPE = /<([a-z]+)((?:\s+[a-z-]+="[^"]*")*)\s*\/>/g;
const ATTR = /([a-z-]+)="([^"]*)"/g;

/**
 * The icon as an element. Built node by node: the page never parses a string as HTML (test/boundaries.test.ts), not
 * even this file's own constants.
 */
export function icon(name: IconName, opts: IconOptions = {}): SVGSVGElement {
  const body = ICONS[name];
  if (!body) throw new Error(`Unknown icon "${name}"`);
  const size = String(opts.size ?? 16);
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs: Record<string, string> = {
    class: opts.className ? `ui-icon ${opts.className}` : 'ui-icon',
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  if (opts.label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opts.label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  for (const [, tag, attrText] of body.matchAll(SHAPE)) {
    const shape = document.createElementNS(SVG_NS, tag!);
    for (const [, k, v] of (attrText ?? '').matchAll(ATTR)) shape.setAttribute(k!, v!);
    svg.append(shape);
  }
  return svg;
}
