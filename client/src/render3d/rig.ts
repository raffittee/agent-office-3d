// Rigged characters (P3-02..P3-04): one skinned mesh per agent from the pipeline's GLB (ADR 0004, ADR 0005), an
// AnimationMixer with crossfades between base clips, procedural pose layers for what the clips lack (typing, raised
// hand while seated, sleep, popcorn…), a per-character tint from the seed, and instanced attachments (provider badge,
// subagent lanyard, held items) placed from bone matrices so they cost a fixed number of draw calls. The Boss's tint is
// the owner's outfit, and it wears no badge (P10-13). Several models can share one view: each character gets the one its
// Appearance names (P10-07/08: body and hair style from the seed), and each model's profile tunes the seat and the arm
// layers. Three recolour slots per model, by vertex mask: the shirt (`_tint`), the skin (`_skin`) and the hair (`_hair`); a
// fourth mask, `_blink`, marks the eyes, which close to the skin colour for a blink (P10-28, blink.ts).
// Reads the sim's characters; never writes them. Falls back to capsule people (characters.ts) until the model loads.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DEFAULT_ARMS, type ArmTuning, type CharacterProfile, type RigBone, type RigClip } from '../../../shared/character-profile';
import type { Appearance } from '../core/appearance';
import { bossAppearance, humanModels, appearanceFor } from '../core/appearance';
import type { BossLook } from '../../../shared/profile';
import type { Character } from '../core/sim/character';
import { SEAT_FOOT_DY } from '../core/layout/builder';
import { TILE, type HeldItem, type Pose } from '../core/vocab';
import { BOSS_ID } from '../core/boss/ids';
import { characterColors, dirYaw, isSeatedPose, poseRig, SEAT_Y, turnTowards, wearsBadge } from './pose';
import { BlinkState } from './blink';
import { addRim, type RimUniform } from './rim';
import { StrideTracker } from './stride';
import { mx, mz } from './units';

export interface RigModel {
  gltf: GLTF;
  profile: CharacterProfile;
}

/**
 * Loads a character's GLB (meshopt-compressed) and its profile. The hair-style variants of a body share one profile:
 * `loadRigModel(base, 'human-m-parted-beard', 'human-m')` reads `human-m.json` and `human-m-parted-beard.glb`.
 */
export async function loadRigModel(base: string, id: string, profileId = id): Promise<RigModel> {
  const res = await fetch(`${base}/${profileId}.json`);
  if (!res.ok) throw new Error(`character profile ${profileId}: HTTP ${res.status}`);
  const profile = (await res.json()) as CharacterProfile;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(`${base}/${profileId === id ? profile.file : `${id}.glb`}`);
  return { gltf, profile };
}

/** The models to load for the rigged settings: model id → the profile it shares. */
export const RIG_MODELS: Record<'humans' | 'robots', Record<string, string>> = {
  humans: Object.fromEntries(humanModels().map((m) => [m, m.replace(/^(human-[mf]).*$/, '$1')])),
  robots: { robot: 'robot' },
};

/**
 * Who a character is (P10-08), for the rigged settings. Humans: from the seed, or the owner's look for the Boss.
 * Robots: the one model, with the seed's shirt colour as before (the Boss wears the owner's outfit).
 */
export function appearanceOf(setting: 'humans' | 'robots', c: Pick<Character, 'id' | 'info'>, boss: BossLook | null): Appearance {
  if (setting === 'robots') {
    const shirt = characterColors(c.id, c.info.seed, c.info.kind === 'sub', boss ? { outfit: boss.outfit, hairColor: boss.hairColor } : null).shirt;
    return { model: 'robot', skin: '#ffffff', hair: '#ffffff', outfit: shirt };
  }
  const models = humanModels();
  return c.id === BOSS_ID && boss ? bossAppearance(boss, models) : appearanceFor(c.info.seed, c.info.look, models);
}

/**
 * The upper-arm pitch and the forearm bend (rad, forward) the arm layer applies for the pose rig's arm `pitch`
 * (ArmTuning). Seated, the model's own sit clip already places the arms, so the pitch is scaled; standing, every
 * model's idle clip hangs them, so it applies as it is.
 */
export function armLift(pitch: number, seated: boolean, arms: ArmTuning): { upper: number; elbow: number } {
  if (!seated) return { upper: pitch, elbow: 0 };
  if (pitch > Math.PI / 2) return { upper: pitch * arms.raiseLift, elbow: arms.raiseElbow };
  return { upper: pitch * arms.typeLift, elbow: arms.elbow ? arms.elbow * Math.min(1, Math.max(0, pitch) / TYPE_PITCH) : 0 };
}

/** The pose rig's typing pitch (pose.ts): the forearm bend reaches `elbow` there. */
const TYPE_PITCH = (68 * Math.PI) / 180;

/**
 * A seat spot is where the sim puts a seated character's feet: the seat tile's centre moved SEAT_FOOT_DY up from the
 * tile's bottom edge (layout/builder.ts), whichever way the seat faces. The seat itself is the tile's centre.
 */
const SEAT_SPOT_TO_CENTRE = TILE / 2 - SEAT_FOOT_DY;

/**
 * Where a character's root goes (m). Seated, the hips go over the seat's centre (the sit clip puts them `seat.back`
 * behind the root, so the root moves that far forward along the facing `yaw`), and the root rises so the seat takes
 * the weight: `seat.up` at the profile's scale, kept on the seat top (SEAT_Y) when `k` (scale / profile scale) shrinks
 * the body (a subagent, a fade). Pure (tested through test/characters.test.ts on the real models).
 */
export function rootPosition(c: Pick<Character, 'x' | 'y' | 'offX' | 'offY' | 'seated'>, seatedPose: boolean, yaw: number, k: number, seat: CharacterProfile['seat'], out: THREE.Vector3): THREE.Vector3 {
  out.set(mx(c.x + c.offX), 0, mz(c.y + c.offY));
  if (!seatedPose) return out;
  if (c.seated) out.z -= mz(SEAT_SPOT_TO_CENTRE);
  const back = seat.back * k;
  out.x += Math.sin(yaw) * back;
  out.z += Math.cos(yaw) * back;
  out.y = SEAT_Y - (SEAT_Y - seat.up) * k;
  return out;
}

/** The base clip for a pose; layers on top add what the clip lacks. Pure (tested). */
export function baseClipFor(pose: Pose, seated: boolean, have: (c: RigClip) => boolean): RigClip {
  if (pose === 'walk') return 'walk';
  if (pose === 'run') return have('run') ? 'run' : 'walk';
  if (isSeatedPose(pose, seated)) return 'sit';
  if (pose === 'raise_hand' && have('wave')) return 'wave';
  if (pose === 'cheer' && have('dance')) return 'dance';
  if ((pose === 'talk' || pose === 'laugh') && have('yes')) return 'yes';
  if (pose === 'sulk' && have('no')) return 'no';
  return 'idle';
}

/** Which procedural layers apply on top of a base clip (the clip already does the rest). */
export function layersFor(pose: Pose, base: RigClip): { arms: boolean; head: boolean; lean: boolean } {
  const clipCovers = (base === 'wave' && pose === 'raise_hand') || (base === 'dance' && pose === 'cheer') || base === 'walk' || base === 'run';
  if (clipCovers) return { arms: false, head: false, lean: false };
  if (base === 'yes' || base === 'no') return { arms: true, head: false, lean: false };
  return { arms: pose !== 'stand' && pose !== 'sit', head: true, lean: true };
}

/** The recolour slots a character wears: the shirt (the robot has only this one), the skin and the hair. */
interface Slots {
  top: THREE.Color;
  skin: THREE.Color;
  hair: THREE.Color;
}

/**
 * One material per character: vertex colors, with the masks recolored by the slot colours. `_tint` = the shirt;
 * `_skin` and `_hair` (the humans' extra masks) only when the model has them. Regions are disjoint and flat per
 * triangle, so the slots never blend. `_blink` (the eyes) mixes toward the skin colour, a shade darker (0.8), by `uBlink`
 * (0 open, 1 closed; this character's own uniform, set only while it is on screen).
 */
function tintedMaterial(base: THREE.Material, slots: Slots, rim: RimUniform, masks: boolean, blink: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  if ('color' in base && base.color instanceof THREE.Color) m.color.copy(base.color);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = { value: slots.top };
    shader.uniforms.uSkin = { value: slots.skin };
    shader.uniforms.uHair = { value: slots.hair };
    shader.uniforms.uBlink = blink;
    shader.vertexShader =
      `attribute float _tint;\n${masks ? 'attribute float _skin;\nattribute float _hair;\nattribute float _blink;\nvarying vec4 vSlots;\n' : 'varying float vTint;\n'}` +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n ${masks ? 'vSlots = vec4(_tint, _skin, _hair, _blink);' : 'vTint = _tint;'}`);
    shader.fragmentShader =
      `uniform vec3 uTint;\n${masks ? 'uniform vec3 uSkin;\nuniform vec3 uHair;\nuniform float uBlink;\nvarying vec4 vSlots;\n' : 'varying float vTint;\n'}` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        masks
          ? '#include <color_fragment>\n diffuseColor.rgb *= mix(mix(mix(vec3(1.0), uTint, vSlots.x), uSkin, vSlots.y), uHair, vSlots.z);\n diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * uSkin * 0.8, vSlots.w * uBlink);'
          : '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(1.0), uTint, vTint);',
      );
  };
  m.customProgramCacheKey = () => (masks ? 'agent-office-tint-slots-blink' : 'agent-office-tint');
  // the night rim light (rim.ts): one more term in the same shader, still one material per character
  addRim(m, rim);
  return m;
}

interface Rigged {
  model: RigModel;
  root: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<RigClip, THREE.AnimationAction>>;
  current: RigClip | null;
  bones: Partial<Record<RigBone, THREE.Bone>>;
  /**
   * The clip's own pose of the layered bones, as the mixer last wrote it. Restored before each mixer update, so the
   * layers never accumulate. It is not the bind pose: the mixer only writes a track whose value changed since the
   * last frame, so a static track (the sit clip's legs and arms) would otherwise stay stuck in the T-pose.
   */
  clip: Map<THREE.Bone, THREE.Quaternion>;
  yaw: number;
  material: THREE.MeshLambertMaterial;
  /** The colours of the recolour slots (the shirt, the skin, the hair), live in the shader. */
  slots: Slots;
  /** The material's own color, and the day/night gain last applied to it. */
  base: THREE.Color;
  gain: number;
  /** Accumulated time for reduced-rate updates. */
  pending: number;
  /** The ground speed the walk and run clips follow (P10-29). */
  stride: StrideTracker;
  /** Blinking (P10-28): this character's state, its shader uniform, and the time since it was last on screen. */
  blink: BlinkState;
  blinkU: { value: number };
  blinkIdle: number;
  hasBlink: boolean;
  sub: boolean;
  provider: string;
}

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpC = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const tmpE = new THREE.Euler();
const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const at = new THREE.Vector3();
const size3 = new THREE.Vector3();
const HELD_COLORS: Partial<Record<HeldItem, string>> = {
  coffee: '#f4efe6',
  water: '#8cc6f0',
  papers: '#f7f5ef',
  laptop: '#3a3d42',
  book: '#b5452f',
  box: '#c9a46b',
  paddle: '#c0392b',
  popcorn: '#f2c94c',
  controller: '#2f3236',
  phone: '#1d2126',
};
const HELD_SIZE: Partial<Record<HeldItem, [number, number, number]>> = {
  coffee: [0.08, 0.1, 0.08],
  water: [0.07, 0.11, 0.07],
  papers: [0.2, 0.02, 0.26],
  laptop: [0.3, 0.02, 0.22],
  book: [0.16, 0.04, 0.22],
  box: [0.3, 0.22, 0.24],
  paddle: [0.15, 0.02, 0.2],
  popcorn: [0.14, 0.16, 0.14],
  controller: [0.14, 0.03, 0.08],
  phone: [0.07, 0.01, 0.13],
};

/**
 * Rotates `bone` about an axis given in the character's own space (x = its right, y = up, z = forward), whatever the
 * bone's local axes are: the axis is carried into the bone's parent space and pre-multiplied.
 */
function rotateInCharacterSpace(bone: THREE.Bone, root: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (!angle || !bone.parent) return;
  // the parent's rotation relative to the character root, from local rotations (no world matrices needed)
  tmpQ2.identity();
  for (let n: THREE.Object3D | null = bone.parent; n && n !== root; n = n.parent) tmpQ2.premultiply(n.quaternion);
  const local = tmpV.copy(axis).applyQuaternion(tmpQ2.invert());
  bone.quaternion.premultiply(tmpQ.setFromAxisAngle(local.normalize(), angle));
}

export class RigView {
  readonly root = new THREE.Group();
  private chars = new Map<string, Rigged>();
  private readonly shadows: THREE.InstancedMesh;
  private readonly badges: THREE.InstancedMesh;
  private readonly lanyards: THREE.InstancedMesh;
  private readonly held: THREE.InstancedMesh;
  private cap = 64;
  providerColors = new Map<string, string>();
  /** Frame counter for reduced-rate updates. */
  private frame = 0;
  /** Day and night (P10-19): brightness gain on every character, so they stay readable after dark. */
  gain = 1;
  /** Night rim light (P10-19): a fresnel glow on every outline (0 = off, see `rimAt`), so people stand out from dark floors. */
  readonly rimUniform: RimUniform = { value: 0 };
  get rim(): number {
    return this.rimUniform.value;
  }
  set rim(v: number) {
    this.rimUniform.value = v;
  }
  /** Is motion reduced now? (world.ts sets `reducedMotion` from a11y.ts; this file stays free of DOM types.) No blinking when it is. */
  reducedMotion: () => boolean = () => false;
  /** The sun casts shadows: characters cast them (set before the first sync). */
  castShadows = false;
  private readonly fallback: RigModel;

  /**
   * Draws a character again from scratch on the next sync (its appearance changed: the Boss's look, P10-13). Its
   * model may differ (a hair style is a model), so it isn't retinted in place.
   */
  invalidate(id: string): void {
    const r = this.chars.get(id);
    if (!r) return;
    this.root.remove(r.root);
    r.mixer.stopAllAction();
    r.material.dispose();
    this.chars.delete(id);
  }

  /**
   * `models` by id, and `appearance`, which says who a character is: the model (an id missing from `models` falls
   * back to the first one) and the skin, hair and shirt colours. A character keeps what it was created with until
   * `invalidate`.
   */
  constructor(
    readonly models: ReadonlyMap<string, RigModel>,
    private readonly appearance: (c: Character) => Appearance,
  ) {
    const first = models.values().next().value;
    if (!first) throw new Error('RigView needs a model');
    this.fallback = first;
    this.root.name = 'rigged-characters';
    this.shadows = this.pool(new THREE.CircleGeometry(0.28, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false }));
    this.badges = this.pool(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial());
    this.lanyards = this.pool(new THREE.BoxGeometry(0.07, 0.1, 0.015), new THREE.MeshLambertMaterial({ color: '#2f6fdd' }));
    this.held = this.pool(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial());
  }

  private pool(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, this.cap);
    m.count = 0;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(m);
    return m;
  }

  private grow(n: number): void {
    if (n <= this.cap) return;
    const cap = 2 ** Math.ceil(Math.log2(n));
    for (const key of ['shadows', 'badges', 'lanyards', 'held'] as const) {
      const old = this[key];
      this.root.remove(old);
      const m = new THREE.InstancedMesh(old.geometry, old.material, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m);
      (this as unknown as Record<string, THREE.InstancedMesh>)[key] = m;
    }
    this.cap = cap;
  }

  /** The model a character is (or will be) drawn with. */
  model(c: Character): RigModel {
    return this.chars.get(c.id)?.model ?? this.models.get(this.appearance(c).model) ?? this.fallback;
  }

  /** A character's current colours ('#rrggbb'), or null when it isn't drawn here. */
  paintOf(id: string): { top: string; skin: string; hair: string } | null {
    const r = this.chars.get(id);
    return r ? { top: `#${r.slots.top.getHexString()}`, skin: `#${r.slots.skin.getHexString()}`, hair: `#${r.slots.hair.getHexString()}` } : null;
  }

  /** A character's eye-closed amount now (0 open to 1 closed; P10-28), or null when it isn't drawn here. */
  blinkOf(id: string): number | null {
    return this.chars.get(id)?.blinkU.value ?? null;
  }

  /** What the stride matching does to a character now (P10-29): the clip playing, its time scale and the ground speed (m/s). */
  strideOf(id: string): { clip: RigClip | null; timeScale: number; speed: number } | null {
    const r = this.chars.get(id);
    if (!r) return null;
    const a = r.current ? r.actions[r.current] : undefined;
    return { clip: r.current, timeScale: a ? a.getEffectiveTimeScale() : 1, speed: r.stride.speed() };
  }

  private create(c: Character): Rigged {
    const look = this.appearance(c);
    const model = this.models.get(look.model) ?? this.fallback;
    const { gltf, profile } = model;
    const root = cloneSkinned(gltf.scene);
    root.name = c.id;
    let mesh: THREE.SkinnedMesh | null = null;
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
    });
    if (!mesh) throw new Error('character model has no skinned mesh');
    const sm = mesh as THREE.SkinnedMesh;
    const slots: Slots = { top: new THREE.Color(look.outfit), skin: new THREE.Color(look.skin), hair: new THREE.Color(look.hair) };
    const blinkU = { value: 0 };
    const material = tintedMaterial(sm.material as THREE.Material, slots, this.rimUniform, sm.geometry.hasAttribute('_skin'), blinkU);
    sm.material = material;
    sm.frustumCulled = false;
    sm.castShadow = this.castShadows;
    const bones: Partial<Record<RigBone, THREE.Bone>> = {};
    for (const [k, name] of Object.entries(profile.bones) as [RigBone, string][]) {
      // three's loader strips '.' and other reserved characters from node names ('UpperArm.L' → 'UpperArmL')
      const b = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
      if (b && (b as THREE.Bone).isBone) bones[k] = b as THREE.Bone;
    }
    const mixer = new THREE.AnimationMixer(root);
    const actions: Rigged['actions'] = {};
    for (const [k, name] of Object.entries(profile.clips) as [RigClip, string | number][]) {
      if (typeof name !== 'string') continue; // walkSpeed and runSpeed are numbers, not clips
      const clip = gltf.animations.find((a) => a.name === name);
      if (!clip) continue;
      const a = mixer.clipAction(clip);
      if (profile.holdClips?.includes(k)) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      actions[k] = a;
    }
    const scale = profile.scale * (c.info.kind === 'sub' ? 0.86 : 1);
    root.scale.setScalar(scale);
    this.root.add(root);
    const clip = new Map<THREE.Bone, THREE.Quaternion>();
    for (const b of Object.values(bones)) if (b) clip.set(b, b.quaternion.clone());
    return { model, root, mesh: sm, mixer, actions, current: null, bones, clip, yaw: dirYaw(c.dir), material, slots, base: material.color.clone(), gain: 1, pending: 0, stride: new StrideTracker(), blink: new BlinkState(c.info.seed), blinkU, blinkIdle: 0, hasBlink: sm.geometry.hasAttribute('_blink'), sub: c.info.kind === 'sub', provider: c.info.provider };
  }

  private play(r: Rigged, clip: RigClip): void {
    if (r.current === clip) return;
    const next = r.actions[clip] ?? r.actions.idle!;
    const prev = r.current ? r.actions[r.current] : undefined;
    // the stride scale (below) only ever applies to the clip that is playing, so every clip starts at its own speed: a
    // crossfade out of a walk never leaves a sped-up clip behind
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(0.25).play();
    if (prev && prev !== next) prev.fadeOut(0.25);
    r.current = clip;
  }

  /** Procedural layers on top of the clip (after the mixer has posed the skeleton). */
  private layer(r: Rigged, c: Character, base: RigClip, seated: boolean): void {
    const L = layersFor(c.pose, base);
    if (!L.arms && !L.head && !L.lean) return;
    const rig = poseRig(c.pose, c.animT, c.info.seed, c.seated, c.held);
    const b = r.bones;
    if (L.lean && b.spine) rotateInCharacterSpace(b.spine, r.root, X, rig.lean);
    if (L.head && b.head) rotateInCharacterSpace(b.head, r.root, X, rig.head);
    if (L.arms) {
      // pitch the arms forward (about the character's x: a negative angle swings a hanging arm forward), bend the
      // elbows at the desk, and roll them out (about z: the left arm is on +x, so out is positive for it)
      const arms = r.model.profile.arms ?? DEFAULT_ARMS;
      for (const [upper, lower, a, side] of [
        [b.upperArmL, b.lowerArmL, rig.armL, 1],
        [b.upperArmR, b.lowerArmR, rig.armR, -1],
      ] as const) {
        if (!upper) continue;
        const lift = armLift(a.pitch, seated, arms);
        rotateInCharacterSpace(upper, r.root, X, -lift.upper);
        rotateInCharacterSpace(upper, r.root, Z, side * a.roll * 0.5);
        if (lower && lift.elbow) rotateInCharacterSpace(lower, r.root, X, -lift.elbow);
      }
    }
  }

  private placed: { c: Character; r: Rigged; seated: boolean }[] = [];

  /**
   * Brings the rigged characters in line with the sim (clips, layers, placement). `visible(c)` = on screen (drawn,
   * full-rate animation). Call attach() after the scene's world matrices are updated.
   */
  sync(list: Iterable<Character>, dt: number, visible: (c: Character) => boolean): void {
    this.placed.length = 0;
    this.frame++;
    const seen = new Set<string>();
    const all = [...list].filter((c) => !c.gone);
    this.grow(all.length);
    for (const c of all) {
      seen.add(c.id);
      let r = this.chars.get(c.id);
      if (!r) {
        r = this.create(c);
        this.chars.set(c.id, r);
      }
      const show = c.alpha > 0.02 && !c.inside;
      // hidden (a stall, a closed elevator, faded out): the character may come back somewhere else, which is no walk
      if (!show) r.stride.reset();
      // off-screen characters aren't drawn (and animate at a quarter of the rate, below)
      const onScreen = show && visible(c);
      r.root.visible = onScreen;
      if (!show) continue;
      if (r.gain !== this.gain) {
        r.gain = this.gain;
        r.material.color.copy(r.base).multiplyScalar(this.gain);
      }
      r.yaw = turnTowards(r.yaw, dirYaw(c.dir), dt * 10);
      // blink only while drawn: the uniform keeps its value off screen, and the time away arrives as one step that
      // restarts the schedule (no burst of catch-up blinks, no jump when the person comes back)
      r.blinkIdle += dt;
      if (onScreen && r.hasBlink) {
        r.blinkU.value = r.blink.step(r.blinkIdle, { reducedMotion: this.reducedMotion(), asleep: c.pose === 'sleep' || c.icon === 'zzz' });
        r.blinkIdle = 0;
      }
      const seated = isSeatedPose(c.pose, c.seated);
      const base = baseClipFor(c.pose, c.seated, (k) => !!r!.actions[k]);
      this.play(r, base);
      const prof = r.model.profile;
      const k = (r.sub ? 0.86 : 1) * Math.min(1, 0.4 + c.alpha * 0.6);
      // off-screen characters animate at a quarter of the rate (P3-06)
      r.pending += dt;
      if (onScreen || this.frame % 4 === 0) {
        // the ground speed is read over the time since the last update (r.pending), not this frame's dt (P10-29)
        r.stride.sample(mx(c.x + c.offX), mz(c.y + c.offY), r.pending, k);
        if (base === 'walk') r.actions.walk?.setEffectiveTimeScale(r.stride.timeScale(prof.clips.walkSpeed ?? 0));
        else if (base === 'run' && r.actions.run) r.actions.run.setEffectiveTimeScale(r.stride.timeScale(prof.clips.runSpeed ?? 0));
        for (const [bone, q] of r.clip) bone.quaternion.copy(q);
        r.mixer.update(r.pending);
        r.pending = 0;
        for (const [bone, q] of r.clip) q.copy(bone.quaternion);
        if (onScreen) this.layer(r, c, base, seated);
      }
      r.root.scale.setScalar(prof.scale * k);
      rootPosition(c, seated, r.yaw, k, prof.seat, r.root.position);
      r.root.rotation.set(0, r.yaw, 0);
      this.placed.push({ c, r, seated });
    }
    for (const [id, r] of this.chars) {
      if (seen.has(id)) continue;
      this.root.remove(r.root);
      r.mixer.stopAllAction();
      r.material.dispose();
      this.chars.delete(id);
    }
  }

  /** Places the instanced attachments (shadow, badge, lanyard, held item) from the bones' world matrices. */
  attach(): void {
    let i = 0;
    for (const { c, r, seated } of this.placed) {
      this.shadows.setMatrixAt(i, tmpM.makeTranslation(mx(c.x + c.offX), 0.012, mz(c.y + c.offY)));
      const chest = r.bones.chest ?? r.bones.spine;
      tmpQ.setFromEuler(tmpE.set(0, r.yaw, 0));
      fwd.set(0, 0, 1).applyQuaternion(tmpQ);
      right.set(1, 0, 0).applyQuaternion(tmpQ);
      if (chest) {
        tmpV.setFromMatrixPosition(chest.matrixWorld);
        at.copy(tmpV).addScaledVector(fwd, 0.17).addScaledVector(right, 0.08);
        at.y += 0.05;
        this.badges.setMatrixAt(i, wearsBadge(c.id) ? tmpM.compose(at, tmpQ, ONE) : ZERO);
        this.badges.setColorAt(i, tmpC.set(this.providerColors.get(c.info.provider) ?? '#888888'));
        if (r.sub) {
          at.copy(tmpV).addScaledVector(fwd, 0.18).addScaledVector(right, -0.06);
          this.lanyards.setMatrixAt(i, tmpM.compose(at, tmpQ, ONE));
        } else this.lanyards.setMatrixAt(i, ZERO);
      } else {
        this.badges.setMatrixAt(i, ZERO);
        this.lanyards.setMatrixAt(i, ZERO);
      }
      const hand = r.bones.handR ?? r.bones.lowerArmR;
      const size = HELD_SIZE[c.held];
      if (hand && size && c.held !== 'none') {
        tmpV.setFromMatrixPosition(hand.matrixWorld);
        if (c.held === 'laptop' && seated) at.copy(tmpV).addScaledVector(fwd, 0.12).setY(Math.max(0.68, tmpV.y - 0.05));
        else at.copy(tmpV).addScaledVector(fwd, 0.06);
        this.held.setMatrixAt(i, tmpM.compose(at, tmpQ, size3.set(size[0], size[1], size[2])));
        this.held.setColorAt(i, tmpC.set(HELD_COLORS[c.held] ?? '#cccccc'));
      } else this.held.setMatrixAt(i, ZERO);
      i++;
    }
    for (const m of [this.shadows, this.badges, this.lanyards, this.held]) {
      m.count = i;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  /** The point above a character's head (m), for labels and picking. */
  headPoint(c: Character, out: THREE.Vector3): THREE.Vector3 {
    const p = this.model(c).profile;
    const h = p.height * p.scale * (c.info.kind === 'sub' ? 0.86 : 1);
    const seated = isSeatedPose(c.pose, c.seated);
    return out.set(mx(c.x + c.offX), seated ? h * 0.78 : h + 0.08, mz(c.y + c.offY));
  }

  repaint(): void {
    // badge colors are written every frame
  }

  dispose(): void {
    for (const r of this.chars.values()) {
      r.mixer.stopAllAction();
      r.material.dispose();
    }
    this.chars.clear();
  }
}
