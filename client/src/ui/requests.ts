// Answering from the office (P7-01, P7-02): a card for every pending permission request or question, bottom right.
// Approve, approve with an "always allow" rule the CLI offered, deny (with an optional reason), or hand it back to the
// terminal; questions get their options and an "Other" field. Shown only when the server's interactive features are on.
// P10-24: a click on a waiting agent in 3D moves that same card next to the agent (`createAnchoredCard`), and the panel
// shows a placeholder line meanwhile. The card is moved, never cloned, so a request only ever has one set of buttons.
import { checkAnswers } from '../../../shared/answers';
import { t } from '../../../shared/i18n';
import type { AgentInfo, AskQuestion, OfficeSnapshot, PermissionAnswer, PermissionDecision, PermissionRequestInfo } from '../../../shared/protocol';
import type { OfficeStore } from '../net/store';
import { showReconnecting } from './hud-model';
import type { WorldApi } from '../render3d/world';
import { nextAnchor, placeCard, type AnchorState, type CloseReason, type Pin } from './card-anchor';
import { button, el, iconButton } from './dom';
import { reportOwnerAction } from './owner-actions';

export interface PendingRequest {
  agent: AgentInfo;
  request: PermissionRequestInfo;
}

/** The agents' pending requests, oldest first (none unless the interactive features are on). */
export function pendingRequests(snap: OfficeSnapshot | null): PendingRequest[] {
  if (!snap?.meta.interactive) return [];
  return snap.agents
    .filter((a): a is AgentInfo & { permission: PermissionRequestInfo } => !!a.permission)
    .map((a) => ({ agent: a, request: a.permission }))
    .sort((x, y) => x.request.createdAt - y.request.createdAt);
}

/** The answers a question form holds, checked like the server does; null while something is missing. */
export function formAnswers(questions: readonly AskQuestion[], picks: ReadonlyMap<number, ReadonlySet<number>>, others: ReadonlyMap<number, string>): PermissionAnswer[] | null {
  const answers = questions.map((q) => {
    const options = [...(picks.get(q.index) ?? [])];
    const other = others.get(q.index)?.trim() ?? '';
    return { question: q.index, ...(options.length ? { options } : {}), ...(other ? { other } : {}) };
  });
  return checkAnswers(questions, answers) ?? null;
}

/** "Always allow" button text: the rules and where they're kept. */
export function suggestionLabel(rules: readonly string[], destination: string): string {
  const where: Record<string, string> = { session: t('this session'), localSettings: t('this project, just you'), projectSettings: t('this project'), userSettings: t('everywhere') };
  return t('Always allow {0} ({1})', [rules.join(', '), where[destination] ?? destination]);
}

/** What a decision means for the Boss: handing the request back to the terminal is not an action in the office. */
export function ownerActionOf(d: PermissionDecision): 'approved' | 'denied' | 'answered' | null {
  return d.behavior === 'allow' ? 'approved' : d.behavior === 'deny' ? 'denied' : d.behavior === 'answer' ? 'answered' : null;
}

async function send(id: string, agentId: string, d: PermissionDecision): Promise<string | null> {
  try {
    const res = await fetch(`/api/permissions/${encodeURIComponent(id)}/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    if (res.ok) {
      // the server accepted it: the Boss may now walk over to this agent (never on a refusal, AC10)
      const kind = ownerActionOf(d);
      if (kind) reportOwnerAction(res, kind, agentId);
      return null;
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error ?? t('Could not send ({0})', [res.status]);
  } catch {
    return t('Agent Office is unreachable');
  }
}

function questionForm(req: PermissionRequestInfo, onChange: (answers: PermissionAnswer[] | null) => void): HTMLElement {
  const form = el('div', 'ui-req-questions');
  const picks = new Map<number, Set<number>>();
  const others = new Map<number, string>();
  const update = () => onChange(formAnswers(req.questions ?? [], picks, others));
  for (const q of req.questions ?? []) {
    const box = el('fieldset', 'ui-req-q');
    box.append(el('legend', '', q.header ? `${q.header} · ${q.question}` : q.question));
    const name = `${req.id}-q${q.index}`;
    for (const o of q.options) {
      const row = el('label', 'ui-req-opt');
      const input = el('input');
      input.type = q.multiSelect ? 'checkbox' : 'radio';
      input.name = name;
      input.addEventListener('change', () => {
        const set = q.multiSelect ? (picks.get(q.index) ?? new Set<number>()) : new Set<number>();
        if (input.checked) set.add(o.index);
        else set.delete(o.index);
        picks.set(q.index, set);
        // single choice: an option clears the "Other" text
        if (!q.multiSelect) {
          others.delete(q.index);
          other.value = '';
        }
        update();
      });
      row.append(input, el('span', '', o.label));
      if (o.description) row.title = o.description;
      box.append(row);
    }
    const other = el('input', 'ui-req-other');
    other.placeholder = t('Other…');
    other.maxLength = 2_000;
    other.addEventListener('input', () => {
      others.set(q.index, other.value);
      if (!q.multiSelect && other.value.trim()) {
        picks.set(q.index, new Set());
        for (const r of box.querySelectorAll<HTMLInputElement>('input[type=radio]')) r.checked = false;
      }
      update();
    });
    box.append(other);
    form.append(box);
  }
  return form;
}

/** A card's "the connection is down" switch (set by the panel): its buttons are disabled and a note says it may be stale. */
const staleSetters = new WeakMap<HTMLElement, (on: boolean) => void>();

function card(item: PendingRequest, world: WorldApi): HTMLElement {
  const { agent, request: req } = item;
  const root = el('article', 'ui-req');
  root.setAttribute('aria-label', t('Request from {0}', [agent.name]));
  root.dataset.requestId = req.id;
  const head = el('header', 'ui-req-head');
  const who = el('button', 'ui-req-who', `${req.icon} ${agent.name}${req.subagent ? ` · ${req.subagent}` : ''}`);
  who.type = 'button';
  who.title = t('Show this agent');
  who.addEventListener('click', () => world.select({ type: 'agent', id: agent.id }, { focus: true }));
  head.append(who, el('span', 'ui-req-what', req.questions?.length ? t('has a question') : t('asks permission')));
  // how many more wait behind this one (refreshed by the list on every snapshot)
  head.append(el('span', 'ui-req-queued', req.queued ? t('+{0} more', [req.queued]) : ''));
  root.append(head);
  const status = el('p', 'ui-req-status');
  status.hidden = true;
  const actions = el('div', 'ui-req-actions');
  const all: HTMLButtonElement[] = [];
  // the buttons are disabled while a decision is being sent, while the connection is down, and (the question form's
  // Send answer) until every question has an answer
  let sending = false;
  let stale = false;
  let sendBtn: HTMLButtonElement | null = null;
  let answers: PermissionAnswer[] | null = null;
  const refresh = () => {
    for (const b of all) b.disabled = sending || stale || (b === sendBtn && !answers);
  };
  const staleNote = el('p', 'ui-req-stale', t('Connection lost: this request may be out of date. Allow and Deny are off until Agent Office is back.'));
  staleNote.hidden = true;
  staleSetters.set(root, (on) => {
    stale = on;
    staleNote.hidden = !on;
    refresh();
  });
  const act = (d: PermissionDecision) => async () => {
    sending = true;
    refresh();
    const err = await send(req.id, agent.id, d);
    if (err) {
      status.textContent = err;
      status.hidden = false;
      sending = false;
      refresh();
    } else {
      status.textContent = t('Sent.');
      status.hidden = false;
    }
  };
  const add = (b: HTMLButtonElement) => {
    all.push(b);
    actions.append(b);
    return b;
  };

  if (req.questions?.length) {
    const send$ = button(t('Send answer'), t('Answer the question from the office'), () => answers && void act({ behavior: 'answer', answers })(), 'ui-btn on');
    sendBtn = send$;
    root.append(
      questionForm(req, (a) => {
        answers = a;
        refresh();
      }),
    );
    add(send$);
  } else {
    root.append(el('div', 'ui-req-title', req.title), el('p', 'ui-req-text', req.text));
    const details = el('details', 'ui-req-details');
    const summary = el('summary', '', t('Arguments'));
    const pre = el('pre');
    details.append(summary, pre);
    details.addEventListener('toggle', () => {
      if (!details.open || pre.textContent) return;
      pre.textContent = t('Loading…');
      fetch(`/api/permissions/${encodeURIComponent(req.id)}`)
        .then((r) => (r.ok ? (r.json() as Promise<PermissionRequestInfo>) : null))
        .then((d) => (pre.textContent = d?.input ?? t('No arguments.')))
        .catch(() => (pre.textContent = t('Could not load the arguments.')));
    });
    root.append(details);
    add(button(t('Allow'), t('Approve this once'), () => void act({ behavior: 'allow' })(), 'ui-btn on'));
    for (const s of req.suggestions ?? []) add(button(suggestionLabel(s.rules, s.destination), t('Approve, and add this rule to Claude Code’s permissions'), () => void act({ behavior: 'allow', suggestion: s.index })()));
  }
  const reason = el('input', 'ui-req-reason');
  reason.placeholder = t('Reason (optional, the agent sees it)');
  reason.maxLength = 1_000;
  add(button(t('Deny'), t('Deny, telling the agent why (optional)'), () => void act({ behavior: 'deny', ...(reason.value.trim() ? { message: reason.value.trim() } : {}) })()));
  add(button(t('Answer in the terminal'), t('Leave this request to the terminal'), () => void act({ behavior: 'terminal' })(), 'ui-btn ui-req-terminal'));
  root.append(reason, actions, status, staleNote);
  refresh();
  return root;
}

/** The Requests panel (bottom right). Its cards can be lent to the anchored card next to an agent, one at a time. */
export interface RequestsPanel {
  readonly el: HTMLElement;
  /**
   * Takes the card of `requestId` out of the panel and returns it for the caller to re-parent; a placeholder line
   * ("Open next to Dina", which calls `onPlaceholder`) stands in for it. Taking another card gives the first one back.
   * null, and nothing changes, when that request isn't pending.
   */
  take(requestId: string, onPlaceholder: () => void): HTMLElement | null;
  /** Puts the card of `requestId` back in its place, if it is the one taken (a no-op once its request is gone). */
  giveBack(requestId: string): void;
}

export function createRequests(store: OfficeStore, world: WorldApi): RequestsPanel {
  const root = el('section', 'ui-requests');
  root.setAttribute('aria-label', t('Requests waiting for you'));
  root.setAttribute('aria-live', 'polite');
  // cards are kept while their request is pending, so a half-filled form survives new snapshots
  const cards = new Map<string, HTMLElement>();
  /** The card lent to the anchored card, and the line that stands in for it here. */
  let taken: { id: string; placeholder: HTMLElement } | null = null;
  // the stream is down (the same rule as the HUD's "Reconnecting…"): what the cards show may be out of date
  let everOpen = store.connection === 'open';
  let stale = false;
  const render = (snap: OfficeSnapshot | null) => {
    const items = pendingRequests(snap);
    const seen = new Set<string>();
    for (const item of items) {
      seen.add(item.request.id);
      const existing = cards.get(item.request.id);
      if (!existing) {
        const c = card(item, world);
        staleSetters.get(c)?.(stale);
        cards.set(item.request.id, c);
      } else {
        const q = existing.querySelector('.ui-req-queued');
        const text = item.request.queued ? t('+{0} more', [item.request.queued]) : '';
        if (q && q.textContent !== text) q.textContent = text;
      }
    }
    for (const [id, c] of cards) {
      if (seen.has(id)) continue;
      c.remove();
      cards.delete(id);
    }
    if (taken && !cards.has(taken.id)) taken = null;
    // re-attach only when the list changed (moving a node would take the focus from a field being typed in)
    const want = items.map((i) => (taken?.id === i.request.id ? taken.placeholder : cards.get(i.request.id)!));
    if (want.length !== root.children.length || want.some((c, i) => root.children[i] !== c)) root.replaceChildren(...want);
    root.hidden = !items.length;
  };
  store.on('snapshot', render);
  store.on('connection', () => {
    if (store.connection === 'open') everOpen = true;
    stale = showReconnecting(store.connection, everOpen);
    for (const c of cards.values()) staleSetters.get(c)?.(stale);
  });
  render(store.snapshot);
  return {
    el: root,
    take(requestId, onPlaceholder) {
      const c = cards.get(requestId);
      const item = pendingRequests(store.snapshot).find((i) => i.request.id === requestId);
      if (!c || !item) return null;
      const placeholder = el('div', 'ui-req ui-req-placeholder');
      placeholder.append(button(t('Open next to {0}', [item.agent.name]), t('Go to the request card next to {0}', [item.agent.name]), onPlaceholder, 'ui-req-who'));
      taken = { id: requestId, placeholder };
      render(store.snapshot);
      return c;
    },
    giveBack(requestId) {
      if (taken?.id !== requestId) return;
      taken = null;
      render(store.snapshot);
    },
  };
}

/** The anchored card's controls: ui/index.ts wires them to the world and the input router. */
export interface AnchoredCard {
  /** Is a card open next to an agent (the input router's `cardOpen`)? */
  isOpen(): boolean;
  /** Opens the card of `requestId` next to `agentId`, or swaps the open one for it. Never acts on the request. */
  pick(agentId: string, requestId: string): void;
  /** Closes the card (Escape, the × button, another selection): it goes back to the Requests panel. */
  close(): void;
}

/** How long the "why it closed" note stays where the card was (ms). */
const NOTE_MS = 6_000;

/**
 * The one request card, moved next to its agent (P10-24, design R5). A non-modal dialog that takes the focus when it
 * opens and gives it back when it closes. It follows the agent's head every frame, stays inside the free part of the
 * view, and pins to the nearest edge with an arrow and a "Center camera" button when the agent is off screen. A
 * request answered elsewhere, or an agent that left, closes it within that snapshot, with a note saying why (AC6).
 */
export function createAnchoredCard(
  parent: HTMLElement,
  store: OfficeStore,
  world: WorldApi,
  panel: RequestsPanel,
  insets: () => { top: number; left: number; right: number; bottom: number },
): AnchoredCard {
  const host = el('div', 'ui-anchor');
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-modal', 'false');
  host.tabIndex = -1;
  host.hidden = true;
  const arrow = el('div', 'ui-anchor-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  const bar = el('div', 'ui-anchor-bar');
  const center = button(t('Center camera'), t('Move the camera to this agent'), () => state && world.focusAgent(state.agentId), 'ui-btn ui-anchor-center');
  const closeBtn = iconButton('close', t('Close (Esc). The request stays in the Requests panel.'), () => api.close(), 'ui-btn ui-anchor-close');
  bar.append(center, closeBtn);
  // why the card closed, shown where it was and read out (a polite live region)
  const note = el('div', 'ui-anchor-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  note.hidden = true;
  parent.append(host, note);

  let state: AnchorState | null = null;
  let name = '';
  let returnFocus: HTMLElement | null = null;
  let raf = 0;
  let size = { w: 0, h: 0 };
  let last = { x: NaN, y: NaN, pinned: 'none' as Pin, angle: NaN, maxH: NaN };
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => (size = { w: host.offsetWidth, h: host.offsetHeight })) : null;
  ro?.observe(host);

  // re-projected every frame while open (the camera pans, rotates and zooms; the agent walks)
  const place = () => {
    raf = 0;
    if (!state) return;
    const head = world.projectHead(state.agentId);
    if (head) {
      const view = { w: innerWidth, h: innerHeight, insets: insets() };
      const maxH = Math.max(160, view.h - view.insets.top - view.insets.bottom - 16);
      if (maxH !== last.maxH) host.style.maxHeight = `${maxH}px`;
      if (!ro) size = { w: host.offsetWidth, h: host.offsetHeight };
      const p = placeCard(head, size, view);
      if (p.x !== last.x || p.y !== last.y) host.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      if (p.pinned !== last.pinned) {
        host.dataset.pinned = p.pinned;
        center.hidden = p.pinned === 'none';
      }
      // the arrow sits where the line from the card's centre to the head leaves the card; none when the head is
      // (almost) under the card
      const cx = size.w / 2;
      const cy = size.h / 2;
      const dx = Math.cos(p.arrowAngle);
      const dy = Math.sin(p.arrowAngle);
      const k = Math.min(Math.abs(dx) > 1e-6 ? cx / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? cy / Math.abs(dy) : Infinity);
      arrow.hidden = Math.hypot(head.x - (p.x + cx), head.y - (p.y + cy)) < k + 6;
      if (p.arrowAngle !== last.angle) arrow.style.transform = `translate(${Math.round(cx + dx * k)}px, ${Math.round(cy + dy * k)}px) rotate(${p.arrowAngle}rad)`;
      last = { x: p.x, y: p.y, pinned: p.pinned, angle: p.arrowAngle, maxH };
    }
    raf = requestAnimationFrame(place);
  };

  const showNote = (text: string) => {
    clearTimeout(noteTimer);
    note.textContent = '';
    note.style.transform = host.style.transform;
    note.hidden = false;
    // set on the next frame, so the live region reads it even when the same words come twice
    requestAnimationFrame(() => (note.textContent = text));
    noteTimer = setTimeout(() => (note.hidden = true), NOTE_MS);
  };

  /** Takes the card of `requestId` down: back to the panel (if still pending), with a note when it went stale. */
  const teardown = (requestId: string, why: CloseReason) => {
    const hadFocus = host.contains(document.activeElement);
    cancelAnimationFrame(raf);
    raf = 0;
    host.hidden = true;
    host.replaceChildren();
    panel.giveBack(requestId);
    if (why === 'resolved') showNote(t('{0}’s request was answered or withdrawn, so its card closed.', [name]));
    else if (why === 'gone') showNote(t('{0} left the office, so its request card closed.', [name]));
    // a swap focuses the new card itself; otherwise the focus goes back where it was, if the card held it
    if (why !== 'swapped' && hadFocus) (returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : document.getElementById('world'))?.focus({ preventScroll: true });
  };

  const apply = (ev: Parameters<typeof nextAnchor>[1]) => {
    const prev = state;
    const next = nextAnchor(state, ev);
    if (prev && next.closedBecause) teardown(prev.requestId, next.closedBecause);
    state = next.state;
  };

  const api: AnchoredCard = {
    isOpen: () => state !== null,
    pick(agentId, requestId) {
      // the desktop widget hides the Requests panel: no card there either
      if (document.documentElement.classList.contains('shell-widget')) return;
      if (state?.agentId === agentId && state.requestId === requestId) return void host.focus({ preventScroll: true });
      const agent = store.agent(agentId);
      if (!agent) return;
      // where the focus was before any card held it
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!state || !host.contains(active)) returnFocus = active;
      // the card itself, moved out of the panel (the previous one, if any, goes back there)
      const c = panel.take(requestId, () => host.focus({ preventScroll: true }));
      if (!c) return;
      apply({ kind: 'pick', agentId, requestId });
      name = agent.name;
      clearTimeout(noteTimer);
      note.hidden = true;
      host.setAttribute('aria-label', t('Request from {0}', [agent.name]));
      host.replaceChildren(arrow, bar, c);
      host.hidden = false;
      center.hidden = true;
      host.dataset.pinned = 'none';
      size = { w: host.offsetWidth, h: host.offsetHeight };
      last = { x: NaN, y: NaN, pinned: 'none', angle: NaN, maxH: NaN };
      place();
      // the dialog takes the focus, not a button: an Enter pressed right after the click must not approve anything
      host.focus({ preventScroll: true });
    },
    close: () => apply({ kind: 'close' }),
  };

  // a stale request closes the card within the snapshot that shows it (AC6)
  store.on('snapshot', (snap) => {
    if (!state || !snap) return;
    const pending = new Map(pendingRequests(snap).filter((p) => p.agent.status === 'waiting').map((p) => [p.agent.id, p.request.id]));
    apply({ kind: 'snapshot', pending, present: new Set(snap.agents.map((a) => a.id)) });
  });
  // the card belongs to the selected agent: selecting someone else, or nobody, puts it back in the panel
  world.onSelect((sel) => {
    if (state && !(sel?.type === 'agent' && sel.id === state.agentId)) api.close();
  });
  return api;
}
