// The request card next to the agent, at DOM level (P10-34; design AC5 and AC6, docs/superpowers/specs/2026-12-09-virtual-world-v2-design.md).
// ui/card-anchor.test.ts covers the pure rules; this drives the real `createRequests` and `createAnchoredCard` over a
// fake DOM (ui/test-dom.ts, no dependency) and the real OfficeStore fed by a fake event stream.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentInfo, OfficeSnapshot, PermissionRequestInfo } from '../../../shared/protocol';
import { OfficeStore, type EventSourceLike } from '../net/store';
import type { Selection, WorldApi } from '../render3d/world';
import { createAnchoredCard, createRequests, type AnchoredCard, type RequestsPanel } from './requests';
import { byText, FakeElement, installFakeDom } from './test-dom';

class FakeSource implements EventSourceLike {
  readyState = 1;
  private handlers = new Map<string, ((ev: Event) => void)[]>();
  addEventListener(type: string, listener: (ev: Event) => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), listener]);
  }
  close(): void {
    this.readyState = 2;
  }
  fire(type: string, data?: unknown): void {
    const ev = (data === undefined ? { type } : { type, data: JSON.stringify(data) }) as unknown as Event;
    this.handlers.get(type)?.forEach((fn) => fn(ev));
  }
}

const request = (id: string, createdAt: number): PermissionRequestInfo => ({ id, provider: 'claude-code', tool: 'Bash', title: `Bash(npm test ${id})`, text: 'Running the tests', icon: 'T', createdAt, expiresAt: createdAt + 300_000 });
const waiting = (id: string, name: string, permission: PermissionRequestInfo | undefined): AgentInfo =>
  ({ id, name, status: permission ? 'waiting' : 'working', waitingFor: permission ? 'approve a permission' : undefined, permission, recent: [], tasks: [] }) as unknown as AgentInfo;

const DINA = 'claude-code:default:dina';
const OMAR = 'claude-code:default:omar';

describe('the request card next to the agent (AC5, AC6)', () => {
  let dom: ReturnType<typeof installFakeDom>;
  let source: FakeSource;
  let store: OfficeStore;
  let rev = 0;
  let parent: FakeElement;
  let panel: RequestsPanel;
  let anchored: AnchoredCard;
  let onSelect: ((sel: Selection) => void)[];
  let fetchMock: ReturnType<typeof vi.fn>;

  /** One snapshot from the server: the agents as they are now. */
  const snapshot = (agents: AgentInfo[]) => {
    const snap = { rev: ++rev, serverTime: Date.now(), rooms: [], agents, accounts: [], meta: { demo: false, interactive: true, sources: [], providers: [], startedAt: 1, version: 't' } } as unknown as OfficeSnapshot;
    source.fire('snapshot', snap);
  };
  const host = () => parent.querySelector('.ui-anchor')!;
  const cardsIn = (root: FakeElement) => root.querySelectorAll('article.ui-req');
  const note = () => parent.querySelector('.ui-anchor-note')!;
  const button = (root: FakeElement, label: string) => {
    const b = byText(root, 'button', label)[0];
    if (!b) throw new Error(`no button "${label}"`);
    return b;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    dom = installFakeDom();
    fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    store = new OfficeStore({
      search: '',
      eventSource: () => (source = new FakeSource()),
    });
    store.connect();
    source.fire('open');
    parent = dom.doc.createElement('div');
    dom.doc.body.append(parent);
    onSelect = [];
    const world = {
      select: vi.fn(),
      focusAgent: vi.fn(),
      onSelect: (cb: (sel: Selection) => void) => void onSelect.push(cb),
      projectHead: () => ({ x: 700, y: 400, onScreen: true }),
    } as unknown as WorldApi;
    panel = createRequests(store, world);
    parent.append(panel.el as unknown as FakeElement);
    anchored = createAnchoredCard(parent as unknown as HTMLElement, store, world, panel, () => ({ top: 64, left: 292, right: 0, bottom: 0 }));
    // two agents waiting, Dina's request older than Omar's
    snapshot([waiting(DINA, 'Dina', request('r1', 10)), waiting(OMAR, 'Omar', request('r2', 20))]);
  });

  afterEach(() => {
    store.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    dom.restore();
    rev = 0;
  });

  describe('AC5: clicking a waiting agent opens the same card as the panel', () => {
    it('the panel has a card for each request, oldest first, and the anchored card starts closed', () => {
      expect(cardsIn(panel.el as unknown as FakeElement).map((c) => c.dataset.requestId)).toEqual(['r1', 'r2']);
      expect(host().hidden).toBe(true);
      expect(anchored.isOpen()).toBe(false);
    });

    it('moves the very same card, never a copy: one request, one set of buttons', () => {
      const original = cardsIn(panel.el as unknown as FakeElement)[0]!;
      anchored.pick(DINA, 'r1');
      expect(anchored.isOpen()).toBe(true);
      expect(host().hidden).toBe(false);
      const open = cardsIn(host());
      expect(open).toHaveLength(1);
      expect(open[0]).toBe(original);
      expect(open[0]!.dataset.requestId).toBe('r1');
      // the panel keeps a line that points at it, and no second card for r1
      const panelEl = panel.el as unknown as FakeElement;
      expect(cardsIn(panelEl).map((c) => c.dataset.requestId)).toEqual(['r2']);
      expect(byText(panelEl, 'button', 'Open next to Dina')).toHaveLength(1);
      expect(byText(panelEl, 'button', 'Allow')).toHaveLength(1);
      expect(byText(host(), 'button', 'Allow')).toHaveLength(1);
    });

    it('is a non-modal dialog named for the agent, and it takes the focus itself, not a button', () => {
      const before = dom.doc.createElement('button');
      parent.append(before);
      before.focus();
      anchored.pick(DINA, 'r1');
      const h = host();
      expect(h.getAttribute('role')).toBe('dialog');
      expect(h.getAttribute('aria-modal')).toBe('false');
      expect(h.getAttribute('aria-label')).toBe('Request from Dina');
      expect(dom.doc.activeElement).toBe(h);
      expect(dom.doc.activeElement.tagName).not.toBe('button');
    });

    it('picking another agent swaps the card: the first goes back to the panel, in its place', () => {
      anchored.pick(DINA, 'r1');
      anchored.pick(OMAR, 'r2');
      expect(cardsIn(host()).map((c) => c.dataset.requestId)).toEqual(['r2']);
      expect(cardsIn(panel.el as unknown as FakeElement).map((c) => c.dataset.requestId)).toEqual(['r1']);
      // the placeholder line now stands in for r2, after r1's card (oldest first)
      const kids = (panel.el as unknown as FakeElement).children;
      expect(kids[0]!.dataset.requestId).toBe('r1');
      expect(kids[1]!.classList.contains('ui-req-placeholder')).toBe(true);
    });

    it('picking the same request again changes nothing (it only refocuses the card)', () => {
      anchored.pick(DINA, 'r1');
      const card = cardsIn(host())[0];
      anchored.pick(DINA, 'r1');
      expect(cardsIn(host())).toEqual([card]);
      expect(anchored.isOpen()).toBe(true);
    });

    it('a request that is not pending opens nothing', () => {
      anchored.pick(DINA, 'r-unknown');
      expect(anchored.isOpen()).toBe(false);
      expect(host().hidden).toBe(true);
      expect(cardsIn(panel.el as unknown as FakeElement)).toHaveLength(2);
    });

    it('does nothing in the desktop widget, which has no Requests panel', () => {
      dom.doc.documentElement.classList.add('shell-widget');
      anchored.pick(DINA, 'r1');
      expect(anchored.isOpen()).toBe(false);
    });

    it('nothing resolves without a button press: opening, frames, snapshots, Enter and closing send nothing', async () => {
      anchored.pick(DINA, 'r1');
      dom.frames.flush();
      snapshot([waiting(DINA, 'Dina', request('r1', 10)), waiting(OMAR, 'Omar', request('r2', 20))]);
      host().dispatch('keydown', { key: 'Enter' });
      host().dispatch('keydown', { key: ' ' });
      button(host(), 'Center camera').dispatch('click');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(fetchMock).not.toHaveBeenCalled();
      anchored.close();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('a press on Allow sends one decision for that request, and only then', async () => {
      anchored.pick(DINA, 'r1');
      button(host(), 'Allow').click();
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { method: string; body: string }];
      expect(url).toBe('/api/permissions/r1/decision');
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({ behavior: 'allow' });
    });

    it('a press on Deny sends the reason the owner typed', async () => {
      anchored.pick(DINA, 'r1');
      const reason = host().querySelector('input.ui-req-reason')!;
      reason.value = ' too risky ';
      button(host(), 'Deny').click();
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toEqual({ behavior: 'deny', message: 'too risky' });
    });
  });

  describe('AC6: a request resolved elsewhere, or an agent that left, closes the card within one snapshot', () => {
    it('answered elsewhere: the agent goes on working, so the card closes and says why', () => {
      anchored.pick(DINA, 'r1');
      expect(anchored.isOpen()).toBe(true);
      snapshot([waiting(DINA, 'Dina', undefined), waiting(OMAR, 'Omar', request('r2', 20))]);
      expect(anchored.isOpen()).toBe(false);
      expect(host().hidden).toBe(true);
      expect(host().children).toHaveLength(0);
      // the request is gone from the panel too (it is not there to come back to), and Omar's is untouched
      expect(cardsIn(panel.el as unknown as FakeElement).map((c) => c.dataset.requestId)).toEqual(['r2']);
      dom.frames.flush();
      expect(note().hidden).toBe(false);
      expect(note().textContent).toBe('Dina’s request was answered or withdrawn, so its card closed.');
      expect(note().getAttribute('aria-live')).toBe('polite');
    });

    it('replaced by the next queued request: the old card closes, the new one waits in the panel', () => {
      anchored.pick(DINA, 'r1');
      snapshot([waiting(DINA, 'Dina', request('r9', 30)), waiting(OMAR, 'Omar', request('r2', 20))]);
      expect(anchored.isOpen()).toBe(false);
      expect(host().hidden).toBe(true);
      expect(cardsIn(panel.el as unknown as FakeElement).map((c) => c.dataset.requestId).sort()).toEqual(['r2', 'r9']);
    });

    it('the agent left the office: the card closes with its own note', () => {
      anchored.pick(DINA, 'r1');
      snapshot([waiting(OMAR, 'Omar', request('r2', 20))]);
      expect(anchored.isOpen()).toBe(false);
      expect(host().hidden).toBe(true);
      dom.frames.flush();
      expect(note().textContent).toBe('Dina left the office, so its request card closed.');
    });

    it('the note goes away by itself', () => {
      anchored.pick(DINA, 'r1');
      snapshot([waiting(DINA, 'Dina', undefined)]);
      dom.frames.flush();
      expect(note().hidden).toBe(false);
      vi.advanceTimersByTime(6_001);
      expect(note().hidden).toBe(true);
    });

    it('a snapshot that still has the request keeps the card open', () => {
      anchored.pick(DINA, 'r1');
      const card = cardsIn(host())[0];
      snapshot([waiting(DINA, 'Dina', request('r1', 10)), waiting(OMAR, 'Omar', request('r2', 20))]);
      expect(anchored.isOpen()).toBe(true);
      expect(cardsIn(host())).toEqual([card]);
    });

    it('a snapshot about someone else changes nothing while no card is open', () => {
      snapshot([waiting(DINA, 'Dina', undefined)]);
      expect(host().hidden).toBe(true);
      expect(note().hidden).toBe(true);
    });
  });

  describe('closing by hand', () => {
    it('the close button puts the card back in the panel and gives the focus back to where it was', () => {
      const before = dom.doc.createElement('button');
      parent.append(before);
      before.focus();
      anchored.pick(DINA, 'r1');
      expect(dom.doc.activeElement).toBe(host());
      const closeBtn = host().querySelectorAll('button').find((b) => b.getAttribute('aria-label')?.startsWith('Close (Esc)'))!;
      closeBtn.click();
      expect(anchored.isOpen()).toBe(false);
      expect(host().hidden).toBe(true);
      expect(cardsIn(panel.el as unknown as FakeElement).map((c) => c.dataset.requestId)).toEqual(['r1', 'r2']);
      expect(note().hidden).toBe(true);
      expect(dom.doc.activeElement).toBe(before);
    });

    it('selecting another agent, or nobody, in the office closes it; selecting the same agent keeps it', () => {
      anchored.pick(DINA, 'r1');
      for (const cb of onSelect) cb({ type: 'agent', id: DINA });
      expect(anchored.isOpen()).toBe(true);
      for (const cb of onSelect) cb({ type: 'agent', id: OMAR });
      expect(anchored.isOpen()).toBe(false);
      anchored.pick(DINA, 'r1');
      for (const cb of onSelect) cb(null);
      expect(anchored.isOpen()).toBe(false);
      expect(cardsIn(panel.el as unknown as FakeElement)).toHaveLength(2);
    });

    it('the card follows the head: it is placed next to it, inside the free area', () => {
      anchored.pick(DINA, 'r1');
      dom.frames.flush();
      expect(host().style.transform).toMatch(/^translate\(\d+px, \d+px\)$/);
      expect(host().dataset.pinned).toBe('none');
    });
  });
});
