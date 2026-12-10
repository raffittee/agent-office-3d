// A minimal fake DOM for the tests of the panels that build elements (P10-34). The repo has no jsdom or happy-dom, and
// adds none: this is just enough of `document` for ui/dom.ts, ui/icons.ts and ui/requests.ts (elements with children,
// attributes, classes, dataset, listeners and focus). Not a browser: no layout, no events beyond `click()`, no CSS.
// Used only by tests; nothing in the app imports it.

type Listener = (ev: { type: string; key?: string; preventDefault(): void; stopPropagation(): void }) => void;

export class FakeText {
  parentNode: FakeElement | null = null;
  constructor(public data: string) {}
  get textContent(): string {
    return this.data;
  }
}

type Child = FakeElement | FakeText;

class FakeClassList {
  constructor(private readonly owner: FakeElement) {}
  private list(): string[] {
    return this.owner.className.split(/\s+/).filter(Boolean);
  }
  contains(c: string): boolean {
    return this.list().includes(c);
  }
  add(...cs: string[]): void {
    this.owner.className = [...new Set([...this.list(), ...cs])].join(' ');
  }
  remove(...cs: string[]): void {
    this.owner.className = this.list().filter((c) => !cs.includes(c)).join(' ');
  }
  toggle(c: string, force?: boolean): boolean {
    const on = force ?? !this.contains(c);
    if (on) this.add(c);
    else this.remove(c);
    return on;
  }
}

class FakeStyle {
  [property: string]: unknown;
  setProperty(k: string, v: string): void {
    this[k] = v;
  }
}

export class FakeElement {
  parentNode: FakeElement | null = null;
  childNodes: Child[] = [];
  className = '';
  hidden = false;
  disabled = false;
  tabIndex = -1;
  title = '';
  type = '';
  value = '';
  placeholder = '';
  maxLength = -1;
  open = false;
  inert = false;
  href = '';
  htmlFor = '';
  id = '';
  rows = 0;
  readonly dataset: Record<string, string> = {};
  readonly classList = new FakeClassList(this);
  readonly style = new FakeStyle();
  private readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, Listener[]>();

  constructor(
    readonly tagName: string,
    readonly ownerDocument: FakeDocument,
  ) {}

  // ---- tree
  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n instanceof FakeElement);
  }
  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): FakeElement | null {
    return this.children.at(-1) ?? null;
  }
  get isConnected(): boolean {
    let n: FakeElement | null = this;
    while (n) {
      if (n === this.ownerDocument.body) return true;
      n = n.parentNode;
    }
    return false;
  }
  private adopt(nodes: (Child | string)[]): Child[] {
    const out = nodes.map((n) => (typeof n === 'string' ? new FakeText(n) : n));
    for (const n of out) {
      if (n instanceof FakeElement) n.remove();
      else n.parentNode?.childNodes.splice(n.parentNode.childNodes.indexOf(n), 1);
      n.parentNode = this;
    }
    return out;
  }
  append(...nodes: (Child | string)[]): void {
    this.childNodes.push(...this.adopt(nodes));
  }
  prepend(...nodes: (Child | string)[]): void {
    this.childNodes.unshift(...this.adopt(nodes));
  }
  replaceChildren(...nodes: (Child | string)[]): void {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    this.append(...nodes);
  }
  insertBefore(node: Child, ref: Child | null): void {
    const [n] = this.adopt([node]);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n!);
    else this.childNodes.splice(i, 0, n!);
  }
  after(...nodes: (Child | string)[]): void {
    const p = this.parentNode;
    if (!p) return;
    const i = p.childNodes.indexOf(this);
    p.childNodes.splice(i + 1, 0, ...p.adopt(nodes));
  }
  remove(): void {
    const p = this.parentNode;
    if (!p) return;
    p.childNodes.splice(p.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  contains(other: unknown): boolean {
    let n: FakeElement | null = other instanceof FakeElement ? other : null;
    while (n) {
      if (n === this) return true;
      n = n.parentNode;
    }
    return false;
  }

  // ---- text and attributes
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(text: string) {
    this.replaceChildren(...(text ? [text] : []));
  }
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k: string): string | null {
    return k === 'class' ? this.className : (this.attrs.get(k) ?? null);
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k);
  }

  // ---- queries: a tag, `.class`, `[attr]`/`[attr=value]`, or `tag.class`, as far as the panels use them
  matches(sel: string): boolean {
    if (sel.trim() === '*') return true;
    const m = /^([a-z0-9]*)((?:\.[\w-]+)*)(?:\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\])?$/i.exec(sel.trim());
    if (!m) return false;
    const [, tag, classes, attr, value] = m;
    if (tag && this.tagName.toLowerCase() !== tag.toLowerCase()) return false;
    for (const c of (classes ?? '').split('.').filter(Boolean)) if (!this.classList.contains(c)) return false;
    if (attr && (value === undefined ? !this.hasAttribute(attr) : this.getAttribute(attr) !== value)) return false;
    return true;
  }
  querySelectorAll(sel: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (n: FakeElement) => {
      for (const c of n.children) {
        if (sel.split(',').some((s) => c.matches(s))) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel: string): FakeElement | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }

  // ---- events and focus
  addEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn));
  }
  /** Fires `type` on this element. A disabled control ignores clicks, like a real one. */
  dispatch(type: string, extra: { key?: string } = {}): void {
    if (this.disabled && type === 'click') return;
    const ev = { type, ...extra, preventDefault() {}, stopPropagation() {} };
    for (const fn of this.listeners.get(type) ?? []) fn(ev);
  }
  click(): void {
    this.dispatch('click');
  }
  focus(): void {
    this.ownerDocument.focused = this;
  }
  blur(): void {
    if (this.ownerDocument.focused === this) this.ownerDocument.focused = null;
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  offsetWidth = 340;
  offsetHeight = 260;
}

export class FakeDocument {
  focused: FakeElement | null = null;
  readonly documentElement = new FakeElement('html', this);
  readonly body = new FakeElement('body', this);
  readonly hidden = false;
  constructor() {
    this.documentElement.append(this.body);
  }
  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
  createElementNS(_ns: string, tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
  /** The focused element while it is still in the page, else the body (like the real one). */
  get activeElement(): FakeElement {
    return this.focused?.isConnected ? this.focused : this.body;
  }
  getElementById(id: string): FakeElement | null {
    return this.body.querySelectorAll('*').find((e) => e.id === id) ?? null;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

/** Every element of a tree whose `.textContent` equals `text` (buttons by their label). */
export function byText(root: FakeElement, tag: string, text: string): FakeElement[] {
  return root.querySelectorAll(tag).filter((e) => e.textContent === text);
}

/** Installs a fake document and the globals the panels read; call the returned function to put the real ones back. */
export function installFakeDom(size = { w: 1280, h: 720 }): { doc: FakeDocument; frames: { flush(): void; pending(): number }; restore(): void } {
  const g = globalThis as unknown as Record<string, unknown>;
  const names = ['document', 'HTMLElement', 'innerWidth', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const before = new Map(names.map((n) => [n, Object.getOwnPropertyDescriptor(g, n)]));
  const doc = new FakeDocument();
  // animation frames are queued, never run by themselves: a test flushes them (place() re-queues itself every frame)
  let queue: { id: number; cb: () => void }[] = [];
  let next = 1;
  Object.assign(g, {
    document: doc,
    HTMLElement: FakeElement,
    innerWidth: size.w,
    innerHeight: size.h,
    requestAnimationFrame: (cb: () => void) => {
      queue.push({ id: next, cb });
      return next++;
    },
    cancelAnimationFrame: (id: number) => {
      queue = queue.filter((q) => q.id !== id);
    },
  });
  return {
    doc,
    frames: {
      flush() {
        const run = queue;
        queue = [];
        for (const q of run) q.cb();
      },
      pending: () => queue.length,
    },
    restore() {
      for (const [n, d] of before) {
        if (d) Object.defineProperty(g, n, d);
        else delete g[n];
      }
    },
  };
}
