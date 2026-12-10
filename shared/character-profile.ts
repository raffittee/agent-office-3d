// A rigged character model's profile: what the asset pipeline (scripts/assets/) writes next to the GLB, and what the
// 3D renderer reads to drive it. Model-agnostic: bone and clip names differ between models, so they are mapped here.

/** The bones the renderer moves for procedural poses (type, raise hand, sleep…) and attaches items to. */
export type RigBone =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'upperArmL'
  | 'lowerArmL'
  | 'handL'
  | 'upperArmR'
  | 'lowerArmR'
  | 'handR'
  | 'upperLegL'
  | 'lowerLegL'
  | 'upperLegR'
  | 'lowerLegR';

/** Base animation clips the renderer layers poses on. Only idle, walk and sit are required. */
export type RigClip = 'idle' | 'walk' | 'run' | 'sit' | 'wave' | 'yes' | 'no' | 'thumbsUp' | 'dance' | 'jump';

export interface CharacterProfile {
  /** File name of the GLB next to this profile. */
  file: string;
  /** Asset id in ASSETS.md. */
  asset: string;
  /** The model's height (m) at scale 1, and the scale that makes it ~1.6 m tall in the office. */
  height: number;
  scale: number;
  /** Seated: how far (m) the hips sit behind/above the seat point, at the profile's scale. */
  seat: { back: number; up: number };
  /**
   * Clip names in the GLB. `sit` is played once and held at its last frame. `walkSpeed` and `runSpeed` (P10-29) are not
   * clips: the ground speed (office m/s, at the profile's scale) the walk and run clips cover, so the renderer can play
   * them at the speed the character really moves (render3d/stride.ts). Absent = the clip plays at its own speed.
   */
  clips: Partial<Record<RigClip, string>> & { idle: string; walk: string; sit: string; walkSpeed?: number; runSpeed?: number };
  /** Clips that play once and hold their last frame. */
  holdClips?: RigClip[];
  bones: Record<RigBone, string>;
  /** Bone local axes differ between models: which local axis bends a limb forward (pitch) for this rig. */
  axes?: { pitch: 'x' | 'y' | 'z'; sign: 1 | -1 };
  /** Material slots baked into the `_TINT` mask: recolored per character by its seed. */
  tintSlots: string[];
  /** How the renderer's procedural arm layers apply to this model while seated (absent = DEFAULT_ARMS). */
  arms?: ArmTuning;
}

/**
 * Per-model tuning of the arm layers on a seated character (P10-07). The seated clips differ: the robot's hangs the
 * arms, the human's rests the hands on the thighs, so the same forward pitch lifts the human's arms to the shoulders.
 * The pose rig's upper-arm pitch (render3d/pose.ts) is scaled by `typeLift` at desk height (pitch ≤ 90°: typing,
 * reading, crossed arms) and by `raiseLift` above it (a raised hand, a stretch); `elbow` (rad) bends the forearms
 * forward at desk height, in proportion to the pitch, and `raiseElbow` (rad, negative = straighten) bends them for a
 * raised hand, so the forearm doesn't fold the hand back onto the head. Standing poses use the pose rig as it is.
 */
export interface ArmTuning {
  typeLift: number;
  raiseLift: number;
  elbow: number;
  raiseElbow: number;
}

/** The values the arm layers had before per-model tuning (the robot's). */
export const DEFAULT_ARMS: ArmTuning = { typeLift: 1, raiseLift: 1, elbow: 0, raiseElbow: 0 };
