// Layout rules that regressed once and are cheap to pin (P10-33): read from ui.css, since the panels are CSS.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../client/src/ui/ui.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of the first top-level rule with exactly this selector. */
const rule = (selector: string): string => {
  const m = new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css);
  return m?.[1] ?? '';
};

describe('the top bar (P10-33)', () => {
  it('the usage strip never wraps onto a second line, and gives way before the counters do', () => {
    const usage = rule('.ui-usage');
    expect(usage).toMatch(/flex-wrap:\s*nowrap/);
    expect(usage).toMatch(/overflow:\s*hidden/);
    expect(usage).toMatch(/min-width:\s*0/);
    expect(rule('.ui-counters')).toMatch(/flex:\s*none/);
    expect(rule('.ui-acct')).toMatch(/flex:\s*none/);
  });

  it('every panel below the bar follows its height variable, not a fixed 68 px', () => {
    expect(css).not.toMatch(/top:\s*(?:66|68)px/);
    for (const sel of ['.ui-sidebar', '.ui-drawer', '.ui-toasts']) expect(rule(sel), sel).toMatch(/top:\s*calc\(var\(--topbar-h\)/);
  });

  it('on a touch screen the bar grows and its buttons are at least 44 px', () => {
    const coarse = /@media \(pointer: coarse\) \{\n\s*:root \{\n\s*--topbar-h:\s*(\d+)px/.exec(css);
    expect(Number(coarse?.[1])).toBeGreaterThanOrEqual(52);
    expect(css).toMatch(/\.ui-topbar \.ui-btn,[^{]*\{\s*min-height:\s*44px;\s*min-width:\s*44px;/);
  });

  it('the words of the counters and of the connection state are visually hidden, never display:none (screen readers keep them)', () => {
    expect(css).not.toMatch(/\.ui-counters \.ui-count:not\(\.alert\) span \{\s*display:\s*none/);
    expect(css).toMatch(/\.ui-conn\.open \.ui-conn-label,[^{]*\{\s*position:\s*absolute;[^}]*clip:\s*rect\(0 0 0 0\)/);
  });
});

describe('narrow windows (P10-33)', () => {
  it('the list and the details sheet never stack: the list hides while the sheet is open', () => {
    expect(css).toMatch(/#ui:has\(\.ui-drawer:not\(\[hidden\]\)\) \.ui-sidebar \{\s*display:\s*none/);
  });

  it('a collapsed list is only its search row', () => {
    expect(css).toMatch(/\.ui-sidebar\.collapsed \.ui-side-body,\s*\.ui-sidebar\.collapsed \.ui-chips \{\s*display:\s*none/);
  });
});
