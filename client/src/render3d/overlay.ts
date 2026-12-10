// The DOM overlay above the canvas (P2-08): one label per character (name tag with a provider dot, bubble, icon)
// and one per room (its name), placed from projected 3D positions, with level of detail and decluttering.
import * as THREE from 'three';
import { providerShape } from '../a11y';
import { BOSS_ID } from '../core/boss/ids';
import { displayRoomName } from '../core/display-names';
import type { Character } from '../core/sim/character';
import type { RoomState } from '../core/sim/room-state';
import type { WorldOptions } from '../core/options';
import type { CameraRig } from './camera';
/** Anything that can say where a character's head is (capsules or rigged models). */
export interface HeadSource {
  headPoint(c: Character, out: THREE.Vector3): THREE.Vector3;
}
import { ALERT_HUE, CLAY_DAY } from '../ui/tokens';
import { declutter, labelFor, type LabelView } from './labels';
import { tm, WALL_H } from './units';

// colours: the design tokens (ui/tokens.ts) as CSS custom properties; the alert bubble is the reserved "needs you" hue
const CSS = `
.ao-overlay { position: absolute; inset: 0; pointer-events: none; overflow: hidden; font: 12px/1.25 system-ui, sans-serif; }
.ao-overlay [hidden] { display: none !important; }
.ao-label { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 2px;
  transform: translate(-50%, -100%); white-space: nowrap; will-change: transform; }
.ao-bubble { max-width: 220px; overflow: hidden; text-overflow: ellipsis; padding: 3px 8px; border-radius: 10px;
  background: var(--panel, ${CLAY_DAY.panel}); color: var(--text, ${CLAY_DAY.text}); box-shadow: 0 2px 8px rgba(0,0,0,.18); }
.ao-bubble.alert { background: var(--alert, ${ALERT_HUE}); color: var(--alert-text, ${CLAY_DAY.alertText}); font-weight: 600; animation: ao-pulse 1.1s ease-in-out infinite; }
.ao-bubble.shell { background: #2f3640; color: #e8f0ff; }
.ao-bubble.deliver { background: #fff4d6; color: #4a3500; }
.ao-name { padding: 1px 6px; border-radius: 8px; background: rgba(20,22,26,.72); color: #fff; font-size: 11px;
  display: inline-flex; align-items: center; gap: 4px; }
.ao-name i { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
.ao-name i[data-shape='diamond'] { border-radius: 0; clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); width: 8px; height: 8px; }
.ao-name i[data-shape='square'] { border-radius: 1px; }
.ao-name i[data-shape='triangle'] { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); width: 8px; height: 8px; }
.ao-name i[data-shape='hexagon'] { border-radius: 0; clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); width: 8px; }
.ao-name i[data-shape='star'] { border-radius: 0; clip-path: polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); width: 9px; height: 9px; }
.ao-name.selected { background: var(--accent, ${CLAY_DAY.accent}); color: var(--accent-text, ${CLAY_DAY.accentText}); }
.ao-icon { font-size: 16px; line-height: 1; filter: drop-shadow(0 1px 1px rgba(0,0,0,.3)); }
.ao-room { position: absolute; left: 0; top: 0; transform: translate(-50%, -50%); padding: 2px 10px; border-radius: 6px;
  background: color-mix(in srgb, var(--panel, ${CLAY_DAY.panel}) 85%, transparent); color: var(--text, ${CLAY_DAY.text}); font-weight: 600; font-size: 12px;
  white-space: nowrap; box-shadow: 0 1px 4px rgba(0,0,0,.12); }
.ao-room.party { background: #ffe066; color: #3a2c00; }
.ao-room.alarm { background: #e5383b; color: #fff; animation: ao-glow 1.1s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .ao-bubble.alert, .ao-room.alarm { animation: none; } }
@keyframes ao-pulse { 50% { transform: scale(1.06); } }
@keyframes ao-glow { 50% { box-shadow: 0 0 14px 4px rgba(229,56,59,.7); } }
`;

interface Entry {
  el: HTMLDivElement;
  name: HTMLDivElement;
  dot: HTMLElement;
  nameText: Text;
  bubble: HTMLDivElement;
  icon: HTMLDivElement;
  last: string;
}

const tmp = new THREE.Vector3();
const pt = { x: 0, y: 0 };

export class Overlay {
  readonly el = document.createElement('div');
  private entries = new Map<string, Entry>();
  private rooms = new Map<string, HTMLDivElement>();
  providerColors = new Map<string, string>();

  constructor(parent: HTMLElement) {
    this.el.className = 'ao-overlay';
    if (!document.getElementById('ao-overlay-css')) {
      const style = document.createElement('style');
      style.id = 'ao-overlay-css';
      style.textContent = CSS;
      document.head.append(style);
    }
    parent.prepend(this.el);
  }

  private entry(id: string): Entry {
    let e = this.entries.get(id);
    if (e) return e;
    const el = document.createElement('div');
    el.className = 'ao-label';
    const icon = document.createElement('div');
    icon.className = 'ao-icon';
    const bubble = document.createElement('div');
    bubble.className = 'ao-bubble';
    const name = document.createElement('div');
    name.className = 'ao-name';
    const dot = document.createElement('i');
    const nameText = document.createTextNode('');
    name.append(dot, nameText);
    el.append(icon, bubble, name);
    this.el.append(el);
    e = { el, name, dot, nameText, bubble, icon, last: '' };
    this.entries.set(id, e);
    return e;
  }

  update(chars: Iterable<Character>, rooms: Iterable<RoomState>, view: HeadSource, rig: CameraRig, opts: WorldOptions, selected: string | null, now: number): void {
    const zoomPx = rig.pxPerMetre;
    const seen = new Set<string>();
    const byId = new Map<string, Character>();
    for (const c of chars) byId.set(c.id, c);
    const placed: { id: string; rect: { x: number; y: number; w: number; h: number }; priority: number; label: LabelView; x: number; y: number }[] = [];
    for (const c of byId.values()) {
      if (c.gone || c.inside || c.alpha < 0.3) continue;
      const label = labelFor(c, now, opts, c.id === selected, zoomPx);
      if (!label.name && !label.bubble && !label.icon) continue;
      rig.project(view.headPoint(c, tmp), pt);
      const w = Math.max(label.name ? label.name.length * 7 + 22 : 0, label.bubble ? Math.min(220, label.bubble.text.length * 6.5 + 30) : 0, 18);
      const h = (label.name ? 18 : 0) + (label.bubble ? 22 : 0) + (label.icon ? 18 : 0);
      placed.push({ id: c.id, rect: { x: pt.x - w / 2, y: pt.y - h, w, h }, priority: label.priority, label, x: pt.x, y: pt.y });
    }
    // room name tags compete too: above plain names, below bubbles and alerts
    const roomTags = this.placeRooms(rooms, rig, zoomPx, now, opts.hideProjectNames);
    const keep = declutter([...placed, ...roomTags]);
    for (const r of roomTags) {
      const el = this.rooms.get(r.roomId)!;
      el.hidden = !keep.has(r.id);
      el.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px) translate(-50%, -50%)`;
    }
    for (const p of placed) {
      // a label that loses the overlap still shows its alert bubble, just without the name
      const kept = keep.has(p.id);
      const label = kept ? p.label : p.label.bubble?.kind === 'alert' ? { ...p.label, name: null, icon: null } : null;
      if (!label) continue;
      seen.add(p.id);
      const e = this.entry(p.id);
      const b = label.bubble;
      const key = `${label.name}|${b?.kind}|${b?.icon}|${b?.text}|${label.icon}|${p.id === selected}`;
      if (key !== e.last) {
        e.last = key;
        e.name.hidden = !label.name;
        e.nameText.data = label.name ?? '';
        e.name.classList.toggle('selected', p.id === selected);
        e.bubble.hidden = !b;
        e.bubble.className = `ao-bubble${b && b.kind !== 'activity' ? ` ${b.kind}` : ''}`;
        e.bubble.textContent = b ? `${b.icon} ${b.text}` : '';
        e.icon.hidden = !label.icon;
        e.icon.textContent = label.icon ?? '';
      }
      const provider = byId.get(p.id)?.info.provider ?? '';
      e.dot.style.background = this.providerColors.get(provider) ?? '#888';
      e.dot.dataset.shape = providerShape(provider);
      // the Boss has no provider: no dot that would make it look like an agent
      e.dot.hidden = p.id === BOSS_ID;
      e.bubble.style.opacity = b ? String(b.opacity) : '1';
      e.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - 4)}px) translate(-50%, -100%)`;
      e.el.hidden = false;
    }
    for (const [id, e] of this.entries) {
      if (seen.has(id)) continue;
      if (byId.has(id)) e.el.hidden = true;
      else {
        e.el.remove();
        this.entries.delete(id);
      }
    }
  }

  /** Room name tags to place (created on demand); tags of rooms that are gone are removed. */
  private placeRooms(rooms: Iterable<RoomState>, rig: CameraRig, zoomPx: number, now: number, hide: boolean): { id: string; roomId: string; rect: { x: number; y: number; w: number; h: number }; priority: number; x: number; y: number }[] {
    const seen = new Set<string>();
    const out: { id: string; roomId: string; rect: { x: number; y: number; w: number; h: number }; priority: number; x: number; y: number }[] = [];
    for (const r of rooms) {
      if (!r.present || r.ghost || r.phase !== 'ready') continue;
      seen.add(r.id);
      let el = this.rooms.get(r.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'ao-room';
        this.el.append(el);
        this.rooms.set(r.id, el);
      }
      // a party or an alarm shows its banner next to the name (P6-04)
      const fx = r.fx && now < r.fx.end ? r.fx : null;
      const name = displayRoomName(r.info, hide);
      const label = fx ? `${name} · ${fx.text}` : name;
      if (el.textContent !== label) el.textContent = label;
      const cls = fx ? `ao-room ${fx.kind}` : 'ao-room';
      if (el.className !== cls) el.className = cls;
      const rect = r.layout.rect;
      // over the room's back wall, centred
      tmp.set(tm(rect.x + rect.w / 2), WALL_H * 0.15, tm(rect.y + 1));
      rig.project(tmp, pt);
      if (zoomPx < 5) {
        el.hidden = true;
        continue;
      }
      const w = label.length * 7.5 + 24;
      out.push({ id: `room:${r.id}`, roomId: r.id, rect: { x: pt.x - w / 2, y: pt.y - 11, w, h: 22 }, priority: 8, x: pt.x, y: pt.y });
    }
    for (const [id, el] of this.rooms) {
      if (seen.has(id)) continue;
      el.remove();
      this.rooms.delete(id);
    }
    return out;
  }

  dispose(): void {
    this.el.remove();
  }
}
