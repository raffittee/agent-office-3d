// The 3D world: store → sim (core/) → building, characters and labels (Three.js + DOM overlay), with the camera
// rig, picking and the API the UI panels use. Pauses while the tab is hidden and fast-forwards the sim on return.
import * as THREE from 'three';
import { t } from '../../../shared/i18n';
import type { BossLook } from '../../../shared/profile';
import { reducedMotion, setMotion, type MotionSetting } from '../a11y';
import { DEFAULT_WORLD_OPTIONS, migrateCharacters, type CharacterSetting, type WorldOptions } from '../core/options';
import { BOSS_ID } from '../core/boss/ids';
import type { PostfxPlan } from '../core/postfx';
import { Sim } from '../core/sim/sim';
import type { OfficeStore } from '../net/store';
import { TileMarker } from './tile-marker';
import { BuildingView, type Cutaway } from './building';
import { attachInput, CameraRig, cameraKey, type ViewInsets } from './camera';
import { CharacterView } from './characters';
import { Overlay } from './overlay';
import { pickCandidates } from './pick';
import { onThemesChanged, themeById, type ThemeEntry } from '../themes/registry';
import { seasonalEntry, seasonFor, type Season, type SeasonMode } from '../themes/seasonal';
import type { SoundCue } from '../audio/scheduler';
import { SoundCues, type SoundView } from '../core/sound-cues';
import { EffectsView } from './effects';
import { LampView } from './lamps';
import { ModelView } from './models';
import { rimAt } from './rim';
import { appearanceOf, loadRigModel, RIG_MODELS, RigView, type RigModel } from './rig';
import { ambientAt, approachAmbient, clampNightBrightness, effectiveHour, lightLevelsAt, NIGHT_BRIGHTNESS_DEFAULT, parseHourParam, type Ambient, type DaylightMode } from '../core/daylight';
import { updateGlass } from './glass';
import { PostfxHost } from './postfx-host';
import { applyDaylight, applyLighting, createScene, type Quality } from './scene';
import { ScreenView } from './screens';
import { mx, mz, tm, TILE_M } from './units';

export type Selection = { type: 'agent'; id: string } | { type: 'room'; id: string } | null;

export interface WorldSettings extends WorldOptions {
  cutaway: Cutaway;
  /** Who works in the office (P10-07): human characters (the default), the robot, or the simple capsule people. */
  characters: CharacterSetting;
  /** The theme pack id (P4-09); '' = the server's default. */
  theme: string;
  /** Day and night (P6-02): follow the local time, or always day / night. */
  daylight: DaylightMode;
  /** Seasonal decorations (P6-07): follow the calendar, off, or a fixed one. */
  season: SeasonMode;
  /** Motion (P8-03): follow the system's reduced-motion preference, or always reduce / never. */
  motion: MotionSetting;
  /** Night brightness (P10-19): how bright a lit room is at night, as a share of its daytime brightness (0.4–1). */
  nightBrightness: number;
  /** Graphics quality (P10-03): 'auto' = medium (low in the desktop widget). Applies on the next page load. */
  graphics: 'auto' | Quality;
}

export const DEFAULT_WORLD_SETTINGS: WorldSettings = { ...DEFAULT_WORLD_OPTIONS, cutaway: 'cut', characters: 'humans', theme: '', daylight: 'auto', season: 'auto', motion: 'auto', nightBrightness: NIGHT_BRIGHTNESS_DEFAULT, graphics: 'auto' };

/** Where the pipeline's character assets are served from. */
const CHARACTER_BASE = 'assets/characters';

export interface WorldApi {
  select(sel: Selection, opts?: { focus?: boolean }): void;
  getSelection(): Selection;
  onSelect(cb: (sel: Selection) => void): () => void;
  /** The agent under the pointer, with its viewport position (for a tooltip), or null. */
  onHover(cb: (hit: { id: string; x: number; y: number } | null) => void): () => void;
  focusAgent(id: string, opts?: { follow?: boolean }): void;
  focusRoom(id: string): void;
  overview(): void;
  zoomBy(factor: number): void;
  rotate(steps: number): void;
  /** A camera key (WASD, arrows, Q/E, +/=/−, F, Escape), from the input router. false: not the camera's. */
  cameraKey(key: string): boolean;
  getOptions(): WorldSettings;
  setOptions(o: Partial<WorldSettings>): void;
  /** The options changed through setOptions (P10-25: the panels redraw the room names when "Hide project names" flips). */
  onOptions(cb: (patch: Partial<WorldSettings>) => void): () => void;
  /** Viewport position just above an agent's head, or null when it isn't on screen. */
  screenPositionOf(agentId: string): { x: number; y: number } | null;
  /**
   * The agent's head in viewport px, on screen or not (P10-24: the anchored card re-projects it every frame and pins
   * to an edge when `onScreen` is false); null when the agent isn't in the office.
   */
  projectHead(agentId: string): { x: number; y: number; onScreen: boolean } | null;
  /**
   * A click in 3D on a waiting agent with a pending request (P10-24): the UI opens that request's card next to it.
   * Fired before the selection changes. Only opens the card: a click never approves or denies anything.
   */
  onRequestPick(cb: (agentId: string, requestId: string) => void): () => void;
  setViewInsets(insets: Partial<ViewInsets>): void;
  /**
   * The floor tile under a viewport position (CSS px), or null when the point misses the floor or the building's
   * grid (P10-17, walk mode). Whether the tile can be walked on is the sim's call (`sim.dispatch`).
   */
  groundTile(clientX: number, clientY: number): { tx: number; ty: number } | null;
  /**
   * Is the owner at the screen (P10-15)? Asked every frame; the Boss fades away at its desk while it says no. Without
   * one the page being visible is the only signal.
   */
  setPresence(present: () => boolean): void;
  /** The Boss's own news: 'timeout' when walk mode hands it back to the director after 60 s without input (P10-17). */
  onBossEvent(cb: (e: 'timeout') => void): () => void;
  /** The theme in use. */
  theme(): ThemeEntry;
  /** Frame stats for the debug readout and the smoke test. */
  stats(): { fps: number; cpuMs: number; phases: { sim: number; sync: number; render: number; labels: number }; calls: number; triangles: number; agents: number; rooms: number; postfx: PostfxPlan };
  /**
   * The Boss from the owner's profile (P10-13): its name, outfit and hair colour, and the seed from the owner id
   * (core/boss/boss.ts seedOf). Kept while the Boss is hidden, so "Show the Boss" brings back the same one.
   */
  setBoss(name: string, look: BossLook, seed?: number): void;
  /** Ambient sound cues (P6-05): keys, elevator dings, games. The UI decides whether they play. */
  onSound(cb: (cue: SoundCue) => void): () => void;
  readonly sim: Sim;
  destroy(): void;
}

/** Pick radius around a character's body (CSS px). */
const PICK_PX = 26;

export function createWorld(canvas: HTMLCanvasElement, overlayParent: HTMLElement, store: OfficeStore, initial: Partial<WorldSettings> = {}, quality: Quality = 'medium'): WorldApi {
  let options: WorldSettings = { ...DEFAULT_WORLD_SETTINGS, ...initial };
  // a setting saved before P10-07 says 'rigged' or 'capsule'
  options.characters = migrateCharacters(options.characters);
  // ?robots=1 draws the robot whatever the setting says (screenshots, comparing); the capsules stay a setting's choice
  const forceRobots = new URLSearchParams(location.search).get('robots') === '1';
  setMotion(options.motion);
  const parts = createScene(canvas, quality);
  const { renderer, scene } = parts;
  // world matrices are updated once per frame in the loop (before attachments), not again inside render()
  scene.matrixWorldAutoUpdate = false;
  // ---- theme: the pack picked in settings, else the server's default (AGENT_OFFICE_THEME), else the built-in default
  // ---- seasonal overlay (P6-07) on top of the theme: ?season=halloween|holiday|none forces one (screenshots)
  const seasonParam = new URLSearchParams(location.search).get('season');
  const seasonOverride = seasonParam === 'halloween' || seasonParam === 'holiday' || seasonParam === 'none' ? seasonParam : null;
  const season = (): Season => seasonFor(seasonOverride ?? options.season, new Date());
  let shownSeason = season();
  const themeFor = (id: string | undefined): ThemeEntry => seasonalEntry(themeById(id), (shownSeason = season()));
  let theme = themeFor(options.theme || store.snapshot?.meta.theme);
  const sim = new Sim({ options: () => options, roomTheme: (seed) => theme.look.roomTheme(seed), template: theme.look.template });
  // the Boss (P10-23) is drawn with everyone (sim.drawables()) but picked, counted and listed never; its name, look and
  // seed come from the owner's profile (P10-13, world.setBoss) once it loads
  const boss: { name: string; seed?: number } = { name: t('Boss') };
  let bossLook: BossLook | null = null;
  const showBoss = () => sim.setBoss(options.showBoss, boss.name, boss.seed);
  showBoss();
  const building = new BuildingView(theme.look);
  building.setShadows(parts.shadows);
  const offEnv = parts.sky.onEnv((env) => building.setEnv(env));
  const models = new ModelView((ready) => building.setLook(theme.look, ready));
  models.shadows = parts.shadows;
  const chars = new CharacterView();
  const cues = new SoundCues(sim);
  const soundCbs = new Set<(c: SoundCue) => void>();
  const soundPt = { x: 0, y: 0 };
  const soundV = new THREE.Vector3();
  const soundView: SoundView = {
    visible(x, y) {
      rig2d.project(soundV.set(mx(x), 0.8, mz(y)), soundPt);
      return soundPt.x > -40 && soundPt.y > -40 && soundPt.x < canvas.clientWidth + 40 && soundPt.y < canvas.clientHeight + 40;
    },
    pan(x, y) {
      rig2d.project(soundV.set(mx(x), 0.8, mz(y)), soundPt);
      const half = Math.max(1, canvas.clientWidth / 2);
      return Math.max(-0.7, Math.min(0.7, ((soundPt.x - half) / half) * 0.7));
    },
    // closer zoom, louder: ~40 px per metre is the overview, ~160 a close-up
    near: () => Math.max(0.45, Math.min(1, 0.3 + rig2d.pxPerMetre / 230)),
  };
  const screens = new ScreenView();
  const marker = new TileMarker();
  const effects = new EffectsView();
  const lamps = new LampView();
  scene.add(building.root, models.root, chars.root, screens.mesh, effects.root, lamps.root, marker.mesh);
  const applyTheme = (next: ThemeEntry) => {
    theme = next;
    applyLighting(parts, next.look);
    post.setRequest(next.look.postfx);
    ambientAt_ = 0;
    models.setTheme(next);
    building.setLook(next.look, models.ready);
    // the sim keeps everyone where they are: rooms only get new palettes and walls
    sim.restyle(next.look.template);
  };
  applyLighting(parts, theme.look);
  models.setTheme(theme);
  // ---- day and night: ?hour=21:30 forces an hour (screenshots, checking a theme at night)
  const hourOverride = parseHourParam(location.search);
  const targetAmbient = () => ambientAt(effectiveHour(options.daylight, hourOverride, new Date()));
  let ambient: Ambient = targetAmbient();
  let ambientAt_ = 0;
  let seasonCheckAt = 0;
  const updateDaylight = (t: number) => {
    if (t - ambientAt_ < 250) return;
    ambientAt_ = t;
    // the calendar moves on (a tab left open over midnight on November 1st)
    if (t - seasonCheckAt > 60_000) {
      seasonCheckAt = t;
      if (season() !== shownSeason) applyTheme(themeFor(theme.look.id));
    }
    // eases over about a second when the setting changes; the clock itself moves slowly anyway
    ambient = approachAmbient(ambient, targetAmbient(), 0.3);
    const l = theme.look.lighting;
    const levels = lightLevelsAt(ambient, { hemi: l.intensity, sun: l.sunIntensity }, clampNightBrightness(options.nightBrightness));
    applyDaylight(parts, theme.look, ambient, levels);
    building.setAmbient(levels, ambient.inside);
    models.levels = levels;
    chars.setGain(levels.charGain);
    chars.rim = rimAt(levels.glassGlow);
    rigGain = levels.charGain;
    rigRim = rimAt(levels.glassGlow);
    for (const r of rigs.values()) {
      r.gain = levels.charGain;
      r.rim = rimAt(levels.glassGlow);
    }
    lamps.setLevels(levels);
    updateGlass(ambient, levels, parts.sun.color, parts.sky.colors.sunDir);
  };
  const offThemes = onThemesChanged(() => applyTheme(themeFor(theme.look.id)));
  const rig2d = new CameraRig();
  // draws the frame: through the post-processing chain on `high` (loaded on demand), straight to the canvas otherwise
  const post = new PostfxHost(parts, rig2d.camera, theme.look.postfx);
  const overlay = new Overlay(overlayParent);
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', t('The 3D office. Drag or use W A S D to move, Q and E to turn; the agent list on the left lists everyone.'));
  // rigged characters replace the capsules once their models have loaded; each set (humans, robots) loads on first use
  const rigs = new Map<'humans' | 'robots', RigView>();
  const loading = new Set<'humans' | 'robots'>();
  const rigSet = (): 'humans' | 'robots' | null => (options.characters === 'capsules' ? null : forceRobots ? 'robots' : options.characters);
  const loadRigs = () => {
    const set = rigSet();
    if (!set || rigs.has(set) || loading.has(set)) return;
    loading.add(set);
    Promise.all(Object.entries(RIG_MODELS[set]).map(async ([id, profile]) => [id, await loadRigModel(CHARACTER_BASE, id, profile)] as const))
      .then((list) => {
        const models = new Map<string, RigModel>(list);
        const r = new RigView(models, (c) => appearanceOf(set, c, bossLook));
        r.castShadows = parts.shadows;
        r.reducedMotion = reducedMotion;
        r.providerColors = chars.providerColors;
        r.gain = rigGain;
        r.rim = rigRim;
        rigs.set(set, r);
        scene.add(r.root);
      })
      .catch((err: unknown) => console.warn(`[world] rigged ${set} unavailable, using capsules`, err))
      .finally(() => loading.delete(set));
  };
  let rigGain = 1;
  let rigRim = 0;
  loadRigs();
  const rig = (): RigView | null => {
    const set = rigSet();
    return set ? (rigs.get(set) ?? null) : null;
  };
  const useRig = () => !!rig();
  const view = () => rig() ?? chars;

  let selection: Selection = null;
  const selectCbs = new Set<(s: Selection) => void>();
  const hoverCbs = new Set<(h: { id: string; x: number; y: number } | null) => void>();
  const requestPickCbs = new Set<(agentId: string, requestId: string) => void>();
  /** The agent's pending request id, when it is waiting on one (the interactive features on), else null. */
  const pendingRequestOf = (id: string): string | null => {
    if (!store.snapshot?.meta.interactive) return null;
    const a = store.agent(id);
    return a?.status === 'waiting' && a.permission ? a.permission.id : null;
  };
  let presence: () => boolean = () => !document.hidden;
  const bossCbs = new Set<(e: 'timeout') => void>();
  const optionsCbs = new Set<(patch: Partial<WorldSettings>) => void>();
  /** Walk mode (P10-17): the player steers the Boss, so a click on the floor is a destination, not a deselect. */
  const walking = () => sim.boss?.control === 'player';
  let hoverId: string | null = null;
  let cursorWalk = false;
  const groundTile = (clientX: number, clientY: number): { tx: number; ty: number } | null => {
    const r = canvas.getBoundingClientRect();
    const g = rig2d.groundAt(clientX - r.left, clientY - r.top);
    if (!g) return null;
    const tx = Math.floor(g.x / TILE_M);
    const ty = Math.floor(g.z / TILE_M);
    const grid = sim.building.grid;
    return tx >= 0 && ty >= 0 && tx < grid.w && ty < grid.h ? { tx, ty } : null;
  };
  let framed = false;
  let boundsKey = '';
  let fps = 0;
  /** Smoothed JavaScript time per frame (sim, scene sync, render submission, labels), in ms. */
  let cpuMs = 0;
  /** Smoothed time per phase (ms): the sim, scene sync (meshes, rigs, screens), render submission, labels. */
  const phases = { sim: 0, sync: 0, render: 0, labels: 0 };
  const ema = (k: keyof typeof phases, v: number) => (phases[k] = phases[k] ? phases[k] * 0.95 + v * 0.05 : v);

  // ---- data
  const applyProviders = () => {
    const colors = new Map((store.snapshot?.meta.providers ?? []).map((p) => [p.id, p.color]));
    chars.providerColors = colors;
    for (const r of rigs.values()) r.providerColors = colors;
    overlay.providerColors = colors;
    chars.repaint();
  };
  let providersKey = '';
  const onSnapshot = () => {
    const snap = store.snapshot;
    if (!snap) return;
    // no theme picked here: follow the server's default
    if (!options.theme && snap.meta.theme && snap.meta.theme !== theme.look.id) {
      const next = themeFor(snap.meta.theme);
      if (next.look.id !== theme.look.id) applyTheme(next);
    }
    sim.applySnapshot(snap, Date.now());
    const key = snap.meta.providers.map((p) => `${p.id}:${p.color}`).join();
    if (key !== providersKey) {
      providersKey = key;
      applyProviders();
    }
    if (selection?.type === 'agent' && !snap.agents.some((a) => a.id === selection!.id) && !sim.chars.has(selection.id)) setSelection(null);
  };
  const offSnap = store.on('snapshot', onSnapshot);
  if (store.snapshot) onSnapshot();

  // ---- selection and picking
  const setSelection = (sel: Selection) => {
    const same = JSON.stringify(sel) === JSON.stringify(selection);
    selection = sel;
    if (sel?.type === 'agent' && options.followSelected) followAgent(sel.id);
    else if (!sel) rig2d.follow = null;
    if (!same) selectCbs.forEach((cb) => cb(sel));
  };

  const tmpV = new THREE.Vector3();
  const pt = { x: 0, y: 0 };
  const pick = (x: number, y: number): string | null => {
    let best: string | null = null;
    let bestD = PICK_PX;
    for (const c of pickCandidates(sim)) {
      // test the head and the middle of the body
      for (const h of [1, 0.55]) {
        view().headPoint(c, tmpV);
        tmpV.y *= h;
        rig2d.project(tmpV, pt);
        const d = Math.hypot(pt.x - x, pt.y - y);
        if (d < bestD) {
          bestD = d;
          best = c.id;
        }
      }
    }
    return best;
  };
  const roomAt = (x: number, y: number): string | null => {
    const g = rig2d.groundAt(x, y);
    if (!g) return null;
    for (const r of sim.rooms.values()) {
      if (!r.present || r.ghost) continue;
      const rect = r.layout.rect;
      if (g.x >= tm(rect.x) && g.x < tm(rect.x + rect.w) && g.z >= tm(rect.y) && g.z < tm(rect.y + rect.h)) return r.id;
    }
    return null;
  };

  const followAgent = (id: string) => {
    rig2d.follow = () => {
      const c = sim.chars.get(id);
      return c ? { x: mx(c.x), z: mz(c.y) } : null;
    };
  };

  const offInput = attachInput(canvas, rig2d, {
    click(x, y) {
      const id = pick(x, y);
      if (id) {
        // the card first, so the selection that follows finds it already anchored to this agent
        const req = pendingRequestOf(id);
        if (req) requestPickCbs.forEach((cb) => cb(id, req));
        setSelection({ type: 'agent', id });
      }
      else if (walking()) {
        // walk mode: the floor is a destination. A wall, a desk or the outside is refused by the sim: nothing moves,
        // and no marker shows
        const r = canvas.getBoundingClientRect();
        const tile = groundTile(x + r.left, y + r.top);
        if (tile && sim.dispatch({ kind: 'go', tx: tile.tx, ty: tile.ty })) marker.show(tile.tx, tile.ty, Date.now());
      } else {
        const room = roomAt(x, y);
        setSelection(room ? { type: 'room', id: room } : null);
      }
    },
    hover(x, y) {
      const id = pick(x, y);
      hoverId = id;
      canvas.style.cursor = id ? 'pointer' : walking() ? 'crosshair' : '';
      hoverCbs.forEach((cb) => cb(id ? { id, x, y } : null));
    },
    leave() {
      hoverId = null;
      hoverCbs.forEach((cb) => cb(null));
    },
    overview: () => api.overview(),
    escape: () => setSelection(null),
  }, { keys: false }); // the keyboard goes through ui/input-router, which calls api.cameraKey

  // ---- loop
  let raf = 0;
  let last = performance.now();
  let running = false;
  const frame = (t: number) => {
    raf = 0;
    if (!running) return;
    const t0 = performance.now();
    const elapsed = Math.max(0, (t - last) / 1000);
    // animations take at most 0.1 s per frame (no jumps after a hitch)
    const dt = Math.min(0.1, elapsed);
    last = t;
    if (elapsed > 0) fps = fps ? fps * 0.95 + (1 / elapsed) * 0.05 : 1 / elapsed;
    const now = Date.now();
    const resized = parts.resize();
    if (resized) post.resize();
    if (resized || !framed) rig2d.setViewport(canvas.clientWidth, canvas.clientHeight);
    const tSim = performance.now();
    // the simulation keeps real time on slow frames (P8-02): up to 0.5 s per frame, in steps of at most 0.1 s, so
    // agents still walk out at their pace on a slow machine and leavers can't pile up
    let left = Math.min(0.5, elapsed);
    do {
      const step = Math.min(0.1, left);
      sim.update(step, now);
      left -= step;
    } while (left > 1e-6);
    // the Boss walks after the agents have moved (design §1): its director, walk mode, and its fade with presence
    if (sim.tickBoss({ present: presence() }, now) === 'timeout') bossCbs.forEach((cb) => cb('timeout'));
    marker.update(now);
    if (walking() !== cursorWalk) {
      cursorWalk = walking();
      if (!hoverId) canvas.style.cursor = cursorWalk ? 'crosshair' : '';
    }
    ema('sim', performance.now() - tSim);
    if (!framed && sim.initialized) {
      framed = true;
      const b = building.bounds(sim);
      rig2d.frame(b);
      rig2d.zoom = rig2d.zoomGoal;
      rig2d.target.copy(rig2d.targetGoal);
    }
    rig2d.update(dt);
    if (sim.initialized) {
      // the sun's shadow covers the building, and follows it as it grows or shrinks
      const b = building.bounds(sim);
      const bk = `${b.x0},${b.z0},${b.x1},${b.z1},${theme.look.wallHeight}`;
      if (bk !== boundsKey) {
        boundsKey = bk;
        parts.setBounds(b, theme.look.wallHeight);
        ambientAt_ = 0;
      }
    }
    updateDaylight(t);
    const tSync = performance.now();
    building.sync(sim, rig2d.yaw, options.cutaway, now, options.hideProjectNames);
    models.sync(sim, now);
    screens.sync(sim, now);
    lamps.setChain(parts.postfxActive);
    lamps.sync(sim, theme.look, now);
    const onScreen = (c: { x: number; y: number }) => {
      tmpV.set(mx(c.x), 0.8, mz(c.y));
      rig2d.project(tmpV, pt);
      return pt.x > -80 && pt.y > -80 && pt.x < canvas.clientWidth + 80 && pt.y < canvas.clientHeight + 80;
    };
    const active = rig();
    for (const r of rigs.values()) if (r !== active) r.root.visible = false;
    if (active) {
      active.root.visible = true;
      chars.root.visible = false;
      active.sync(sim.drawables(), dt, onScreen);
      // one world-matrix update per frame: the attachments read bone positions from it, and render() skips its own
      scene.updateMatrixWorld();
      active.attach();
    } else {
      chars.root.visible = true;
      chars.sync(sim.drawables(), dt);
    }
    effects.sync(sim, view(), now, dt);
    sim.effects.length = 0;
    if (soundCbs.size && sim.initialized) cues.update(now, soundView, (c) => soundCbs.forEach((cb) => cb(c)));
    if (!useRig()) scene.updateMatrixWorld();
    const tRender = performance.now();
    ema('sync', tRender - tSync);
    parts.beforeRender(t);
    post.render(ambient.night);
    const tLabels = performance.now();
    ema('render', tLabels - tRender);
    overlay.update(sim.drawables(), sim.rooms.values(), view(), rig2d, options, selection?.type === 'agent' ? selection.id : null, now);
    ema('labels', performance.now() - tLabels);
    const spent = performance.now() - t0;
    cpuMs = cpuMs ? cpuMs * 0.95 + spent * 0.05 : spent;
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVisibility = () => {
    if (document.hidden) stop();
    else {
      // everyone jumps to where they were going while the tab was hidden
      if (sim.initialized) sim.fastForward(Date.now());
      start();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) start();

  const api: WorldApi = {
    sim,
    select(sel, opts) {
      setSelection(sel);
      if (opts?.focus && sel?.type === 'agent') api.focusAgent(sel.id);
      if (opts?.focus && sel?.type === 'room') api.focusRoom(sel.id);
    },
    getSelection: () => selection,
    onSelect(cb) {
      selectCbs.add(cb);
      return () => void selectCbs.delete(cb);
    },
    onHover(cb) {
      hoverCbs.add(cb);
      return () => void hoverCbs.delete(cb);
    },
    focusAgent(id, opts) {
      const c = sim.chars.get(id);
      if (!c) return;
      rig2d.focus(mx(c.x), mz(c.y), Math.min(rig2d.zoomGoal, 16));
      if (opts?.follow ?? options.followSelected) followAgent(id);
    },
    focusRoom(id) {
      const r = sim.rooms.get(id);
      if (!r) return;
      const rect = r.layout.rect;
      rig2d.frame({ x0: tm(rect.x), z0: tm(rect.y), x1: tm(rect.x + rect.w), z1: tm(rect.y + rect.h) });
    },
    overview() {
      rig2d.frame(building.bounds(sim));
    },
    zoomBy: (f) => rig2d.zoomBy(f),
    rotate: (s) => rig2d.rotate(s),
    cameraKey: (key) => cameraKey(rig2d, key, { overview: () => api.overview(), escape: () => setSelection(null) }),
    getOptions: () => ({ ...options }),
    setOptions(o) {
      const themeChanged = o.theme !== undefined && o.theme !== options.theme;
      options = { ...options, ...o };
      if (o.motion !== undefined) setMotion(o.motion);
      if (o.showBoss !== undefined) showBoss();
      if (o.characters !== undefined) loadRigs();
      if (o.nightBrightness !== undefined || o.daylight !== undefined) ambientAt_ = 0;
      if (themeChanged) {
        const next = themeFor(options.theme || store.snapshot?.meta.theme);
        if (next.look.id !== theme.look.id) applyTheme(next);
      } else if (o.season !== undefined && season() !== shownSeason) applyTheme(themeFor(theme.look.id));
      if (o.followSelected === false) rig2d.follow = null;
      if (o.followSelected && selection?.type === 'agent') followAgent(selection.id);
      optionsCbs.forEach((cb) => cb(o));
    },
    onOptions(cb) {
      optionsCbs.add(cb);
      return () => void optionsCbs.delete(cb);
    },
    screenPositionOf(agentId) {
      const c = sim.chars.get(agentId);
      if (!c || c.inside || c.gone) return null;
      rig2d.project(view().headPoint(c, tmpV), pt);
      const r = canvas.getBoundingClientRect();
      if (pt.x < 0 || pt.y < 0 || pt.x > r.width || pt.y > r.height) return null;
      return { x: pt.x + r.left, y: pt.y + r.top };
    },
    projectHead(agentId) {
      const c = sim.chars.get(agentId);
      if (!c || c.gone) return null;
      rig2d.project(view().headPoint(c, tmpV), pt);
      const r = canvas.getBoundingClientRect();
      const onScreen = !c.inside && pt.x >= 0 && pt.y >= 0 && pt.x <= r.width && pt.y <= r.height;
      return { x: pt.x + r.left, y: pt.y + r.top, onScreen };
    },
    onRequestPick(cb) {
      requestPickCbs.add(cb);
      return () => void requestPickCbs.delete(cb);
    },
    setViewInsets(insets) {
      rig2d.insets = { ...rig2d.insets, ...insets };
    },
    groundTile,
    setPresence(fn) {
      presence = fn;
    },
    onBossEvent(cb) {
      bossCbs.add(cb);
      return () => void bossCbs.delete(cb);
    },
    theme: () => theme,
    setBoss(name, look, seed) {
      boss.name = name;
      if (seed !== undefined) boss.seed = seed;
      bossLook = look;
      chars.setBossLook({ outfit: look.outfit, hairColor: look.hairColor });
      // the Boss's hair style is a model, so it is drawn again from its new look
      for (const r of rigs.values()) r.invalidate(BOSS_ID);
      showBoss();
    },
    onSound(cb) {
      soundCbs.add(cb);
      return () => soundCbs.delete(cb);
    },
    stats: () => ({ fps: Math.round(fps), cpuMs: +cpuMs.toFixed(2), phases: { sim: +phases.sim.toFixed(2), sync: +phases.sync.toFixed(2), render: +phases.render.toFixed(2), labels: +phases.labels.toFixed(2) }, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, agents: sim.chars.size, rooms: [...sim.rooms.values()].filter((r) => !r.ghost).length, postfx: post.plan() }),
    destroy() {
      stop();
      offSnap();
      offThemes();
      offEnv();
      offInput();
      document.removeEventListener('visibilitychange', onVisibility);
      overlay.dispose();
      building.dispose();
      models.dispose();
      effects.dispose();
      screens.dispose();
      lamps.dispose();
      marker.dispose();
      chars.dispose();
      post.dispose();
      parts.dispose();
    },
  };
  return api;
}
