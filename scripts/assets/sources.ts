// Third-party asset sources (every one is also listed in ASSETS.md). Downloads go to assets-src/ (git-ignored) and are
// checked against the pinned SHA-256 before the pipeline touches them. Local sources are packs that can't be
// downloaded by a script: they're unzipped by hand into assets-incoming/ (git-ignored), and every file the pipeline
// reads is checked against its own pinned SHA-256 (P10-21).
import type { CharacterProfile } from '../../shared/character-profile';
import type { RegionBakeOptions, RetargetOptions } from './pipeline';

/** A source downloaded from a URL into assets-src/<id>/. */
export interface Source {
  id: string;
  url: string;
  /** Pinned SHA-256 of the download; null = not pinned yet (fetch prints it so it can be pinned). */
  sha256: string | null;
  author: string;
  license: 'CC0-1.0';
  /** For a zip: the entry to extract. */
  entry?: string;
}

/** A source read in place from a folder on this machine (never copied, never executed: only hashed and parsed). */
export interface LocalSource {
  id: string;
  /** Folder relative to the repo root, e.g. 'assets-incoming/Universal Base Characters[Standard]'. */
  local: string;
  /** Path relative to `local` (forward slashes) → pinned SHA-256. */
  files: Record<string, string>;
  /** The file the pipeline loads (a .gltf), relative to `local`; it is one of `files`. */
  entry: string;
  author: string;
  license: 'CC0-1.0';
}

export type AnySource = Source | LocalSource;

export const isLocal = (s: AnySource): s is LocalSource => 'local' in s;

// Universal Base Characters [Standard] (Quaternius), unzipped into assets-incoming/ (see assets-incoming/README.md).
// The pins cover each .gltf plus the .bin and PNGs its `buffers` and `images` reference. Two references are broken in
// the pack itself and so can't be pinned: both bodies point at `T_Eye_Normal_png.png`, and the male body at
// `T_Hair_1_Normal_png.png`, which don't exist (the folder has `T_Eye_Normal.png` and `T_Hair_1_Normal.png`). They
// are normal maps, which the pipeline drops when it bakes colors.
const UBC = 'assets-incoming/Universal Base Characters[Standard]';
const BODY = 'Base Characters/Godot - UE/';
// The hair comes from "Rigged to Head Bone/glTF (Godot -Unreal)" (the folder's real name, with its odd spacing), not
// "Origin at 0/glTF (Godot)": rigged to the head bone, a hairstyle follows the head when it is bound to the skeleton.
const HAIR = 'Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/';

export const SOURCES: AnySource[] = [
  {
    id: 'robot-expressive',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/RobotExpressive/RobotExpressive.glb',
    sha256: '047f5e5fb3bb6d378bd1df16ca6137f2a596c99b3a1b5690b4020c05aaf6f319',
    author: 'Tomás Laulhé (Quaternius); modifications by Don McCurdy',
    license: 'CC0-1.0',
  },
  {
    id: 'universal-animation-library',
    url: 'https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip',
    sha256: '18ff1a7215f4852b320203e8aaf02a1578b5c8eef9027fbaedfcedc7b85a3ac2',
    author: 'Quaternius',
    license: 'CC0-1.0',
    entry: 'Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb',
  },
  {
    id: 'ubc-male',
    local: UBC,
    entry: `${BODY}Superhero_Male_FullBody.gltf`,
    files: {
      [`${BODY}Superhero_Male_FullBody.gltf`]: 'e7fcea214ecf8855afbf910b50de6f9c7d1decfb71ca28bad8a4481452dafeb4',
      [`${BODY}Superhero_Male_FullBody.bin`]: '459003f9745853ae562a85506a2b94dd56515c1f37728f9fa3d2ce1a3e4cd92f',
      [`${BODY}T_Eye_Brown.png`]: 'd08e3356a83211bc6ca21fe3a8e39f4b5c1a3b8f85457fc2c0fb57be09935025',
      [`${BODY}T_Hair_1_BaseColor.png`]: 'bc7aa863bd22ab0a995cd838cceb4d3a5186ee54ee2fb0108fad85d20c057e6e',
      [`${BODY}T_Superhero_Male_Dark.png`]: 'df680cbc1967a61e85998bfafb8f7bc0a36dd604bb3266486c4b06b1a184bb45',
      [`${BODY}T_Superhero_Male_Normal.png`]: '9b25cf9200216eb754b79cf4c63b5380c419780788322f3c57cdd2b3e02679a6',
      [`${BODY}T_Superhero_Male_Roughness.png`]: 'c70dabf48574cda55644d556beae1ee7cf1bdcf68a50d259d20f2f2358f27991',
    },
    author: 'Quaternius',
    license: 'CC0-1.0',
  },
  {
    id: 'ubc-female',
    local: UBC,
    entry: `${BODY}Superhero_Female_FullBody.gltf`,
    files: {
      [`${BODY}Superhero_Female_FullBody.gltf`]: 'adedf28000a0716f689b009a70314506fc62f827498f77ba852acb5610f3f3f4',
      [`${BODY}Superhero_Female_FullBody.bin`]: '3a8220a485b33d05d879115a50697728b45a151781106033afb8b8c243fca208',
      [`${BODY}T_Eye_Brown.png`]: 'd08e3356a83211bc6ca21fe3a8e39f4b5c1a3b8f85457fc2c0fb57be09935025',
      [`${BODY}T_Hair_2_BaseColor.png`]: 'f9f4f2fb3eeeefb0b6f0fdef38b0770fd6607640c1c680b8139dd76697e9f9b3',
      [`${BODY}T_Hair_2_Normal.png`]: '172f230aae0d4366c3cfc0402b2e6d1811b11f8487344bff28605eeacac1558d',
      [`${BODY}T_Superhero_Female_Dark_BaseColor.png`]: 'd366843ee7d9e9f37ec87a0e1c98c7f2e45573c08eeb80a51a6d9344e68cf288',
      [`${BODY}T_Superhero_Female_Normal.png`]: 'cf922460b43ccd31e983e34db05514c9d451dd2f9cdd01a843978e797719f859',
      [`${BODY}T_Superhero_Female_Roughness.png`]: 'd2beabf2bd0313e32c68dcdbb80dca371a6e994fabf96efa97128bf9f14fa57b',
    },
    author: 'Quaternius',
    license: 'CC0-1.0',
  },
  {
    id: 'ubc-hair',
    local: UBC,
    entry: `${HAIR}Hair_SimpleParted.gltf`,
    files: {
      [`${HAIR}Eyebrows_Female.gltf`]: 'ec294eb3dbe1b2027090e336255fa34ade5f2182c8964530404f3af7ad45939e',
      [`${HAIR}Eyebrows_Female.bin`]: '7a450832ca276c3d8299acaf78cd83c53b4290d79375c85266286ef617932e46',
      [`${HAIR}Eyebrows_Regular.gltf`]: 'ced6afcce12cc72a27e30fc06880401aff2b3fe883a01739299a5b49e5f7509e',
      [`${HAIR}Eyebrows_Regular.bin`]: '11b8092c27f17b329210d057eb69019d73130154b45a396b32801975099ffdf5',
      [`${HAIR}Hair_Beard.gltf`]: '80013b9791ce12c65fbe693cf669b02ef5c38091c653bf13b9415d2d8380e0ce',
      [`${HAIR}Hair_Beard.bin`]: 'bf2f46ef5808665ef31082f787bc68c51ff063e81b76ca1a51ac86a9ae723be7',
      [`${HAIR}Hair_Buns.gltf`]: 'cbdd6f509ec8f1021361b53da6fa1a077b95762ebc8bc2d8acae59bb0cb263c1',
      [`${HAIR}Hair_Buns.bin`]: '811606cc84f0bfdefa2e6f1396f3d94c35138308a96d78a4f447b2e7dfc6ed6c',
      [`${HAIR}Hair_Buzzed.gltf`]: '6e709c691d4feccda9788df917bf9604e751f02da21cee2bc81bcc3d26b3b580',
      [`${HAIR}Hair_Buzzed.bin`]: '5d4b5452ff879ed1d516694be57d1106c070c7133e747a8c9432b01ebf20e908',
      [`${HAIR}Hair_BuzzedFemale.gltf`]: '096a7a4ea5bcadc588f4c1e95f04b3461f8a20f3643a0308cfd23e81e180ab32',
      [`${HAIR}Hair_BuzzedFemale.bin`]: '48fcdac8751e85c1d08ac9ff25b5c4d649e5b5d450d37ad8743b9f111a3a7e04',
      [`${HAIR}Hair_Long.gltf`]: '27e2c63e8f98c79fb600268ffcc92b36c621b8653b5a7dcbadb08328f3f887a9',
      [`${HAIR}Hair_Long.bin`]: '268fd531d2c2ac321783d36fcf106d15c5c76e8923eec2c8704d5fe9de953589',
      [`${HAIR}Hair_SimpleParted.gltf`]: 'fe0f354d7f95d83d38e15c60794dcc063fa4d60550706f3d7ba51491cdc07c56',
      [`${HAIR}Hair_SimpleParted.bin`]: 'ecd7c81959f3985d6254458a440daaaa18a8bfbb1dbe111c68a04a72374d54db',
      [`${HAIR}T_Hair_1_BaseColor.png`]: 'bc7aa863bd22ab0a995cd838cceb4d3a5186ee54ee2fb0108fad85d20c057e6e',
      [`${HAIR}T_Hair_1_Normal.png`]: '57fd0ad8c96a4d01b38769637e066cecaa285b456f6e48ce00863754a457affb',
      [`${HAIR}T_Hair_2_BaseColor.png`]: 'f9f4f2fb3eeeefb0b6f0fdef38b0770fd6607640c1c680b8139dd76697e9f9b3',
      [`${HAIR}T_Hair_2_Normal.png`]: '172f230aae0d4366c3cfc0402b2e6d1811b11f8487344bff28605eeacac1558d',
    },
    author: 'Quaternius',
    license: 'CC0-1.0',
  },
];

/** A character the pipeline builds: source, the joints to keep, the slots to recolor, and the runtime profile. */
export interface CharacterBuild {
  id: string;
  source: string;
  keepJoint(name: string): boolean;
  /** Height (m) the character should have in the office; the build measures the model and sets `scale`. */
  targetHeight: number;
  profile: Omit<CharacterProfile, 'file' | 'asset' | 'height' | 'scale'>;
  /** Human characters (P10-01): textures baked into palette regions instead of material colours (bakeSlots). */
  bake?: { regions: Record<string, string> } & RegionBakeOptions;
  /** The parts (a hairstyle, and a beard on top of it) from a local source, each merged onto `bone`. */
  hair?: { source: string; file: string | readonly string[]; bone: string };
  /** Clips retargeted from another rig's source (the body has none). */
  anim?: { source: string } & RetargetOptions;
  /** Triangle target for decimation (none = keep the model's own). */
  triangles?: number;
  /** Parts (by mesh name) that decimation leaves whole; the rest of the model takes a bigger cut to pay for them. */
  keepWhole?: RegExp;
  /**
   * Several builds can share one profile (the hair-style variants of a body, P10-08): the profile's name (default: the
   * build's id) and the GLB its `file` names (default: this build's own).
   */
  profileName?: string;
  profileFile?: string;
}

// ---------------------------------------------------------------- human characters (P10-01 spike, ADR 0008)

/** Fingers and leaf bones go: 65 joints → 23 (≤ 25, ADR 0004). Their weights move to the hand and the foot. */
const HUMAN_DROP = /(thumb|index|middle|ring|pinky|_leaf)/i;

/** Universal Animation Library (Godot, Rigify names) → Universal Base Characters (UE names). Both rest in a T-pose. */
const UAL_TO_UBC: Record<string, string> = {
  root: 'root',
  'DEF-hips': 'pelvis',
  'DEF-spine.001': 'spine_01',
  'DEF-spine.002': 'spine_02',
  'DEF-spine.003': 'spine_03',
  'DEF-neck': 'neck_01',
  'DEF-head': 'Head',
  ...Object.fromEntries(
    (['L', 'R'] as const).flatMap((s) => {
      const t = s.toLowerCase();
      return [
        [`DEF-shoulder.${s}`, `clavicle_${t}`],
        [`DEF-upper_arm.${s}`, `upperarm_${t}`],
        [`DEF-forearm.${s}`, `lowerarm_${t}`],
        [`DEF-hand.${s}`, `hand_${t}`],
        [`DEF-thigh.${s}`, `thigh_${t}`],
        [`DEF-shin.${s}`, `calf_${t}`],
        [`DEF-foot.${s}`, `foot_${t}`],
        [`DEF-toe.${s}`, `ball_${t}`],
      ];
    }),
  ),
};

/**
 * Palette regions (sRGB). `top` is near white because the renderer multiplies it by each character's shirt colour
 * (`_TINT`). `skin` and `hair` are classified by these colours but baked white (HUMAN_PAINT), and recoloured per
 * character by `_SKIN` and `_HAIR` (P10-08). Trousers, shoes and eyes stay as they are.
 */
const HUMAN_REGIONS = { skin: '#c99a76', hair: '#4b3527', top: '#e6e6e6', bottom: '#3b4252', shoes: '#2a2624', eyes: '#2f2622', sclera: '#e9e4dc' };

/** Skin and hair ship neutral and are recoloured per character by their own slot (`_SKIN`, `_HAIR`; render3d/rig.ts). */
const HUMAN_PAINT = { skin: '#ffffff', hair: '#ffffff' };
/**
 * `_BLINK` (P10-28) marks the eye mesh (iris and sclera): the renderer mixes it toward the skin colour while a character
 * blinks. The eyebrows are in the hair slot and stay.
 */
const HUMAN_SLOTS = { _SKIN: ['skin'], _HAIR: ['hair'], _BLINK: ['eyes', 'sclera'] };

/**
 * The hair styles built for each body (the pack's own names), so the variants are `human-m-parted`, `human-m-buzzed`,
 * `human-m-parted-beard`, `human-m-buzzed-beard`, `human-f-buns`, `human-f-long` and `human-f-buzzed` (P10-30: the beard
 * is its own part, worn with a hairstyle). core/appearance.ts HAIR_STYLES lists the same styles (test/assets.test.ts
 * checks the committed files). The first style of a body is the one its profile names.
 */
const HAIR_STYLES = {
  m: [
    ['parted', 'Hair_SimpleParted.gltf'],
    ['buzzed', 'Hair_Buzzed.gltf'],
    ['parted-beard', ['Hair_SimpleParted.gltf', 'Hair_Beard.gltf']],
    ['buzzed-beard', ['Hair_Buzzed.gltf', 'Hair_Beard.gltf']],
  ],
  f: [
    ['buns', 'Hair_Buns.gltf'],
    ['long', 'Hair_Long.gltf'],
    ['buzzed', 'Hair_BuzzedFemale.gltf'],
  ],
} as const;

/**
 * Humans are 1.55 m tall in the office (P10-07): at the spike's 1.75 m the desks (0.75 m) looked low, and 1.55 m keeps
 * a seated typist's hands at the keyboard. Picked from the close-up shots (docs/progress/shots/p10-07-*.png).
 */
const HUMAN_HEIGHT = 1.55;

/**
 * The arm layers on a seated human (ArmTuning): the sit clip rests the hands on the thighs, so typing needs little
 * shoulder pitch and a bent elbow; a raised hand needs the full pitch.
 */
const HUMAN_ARMS = { typeLift: 0.35, raiseLift: 1, elbow: 0.5, raiseElbow: -1 };

/**
 * `seat` (P10-07): measured on the built model at HUMAN_HEIGHT (test/characters.test.ts checks it): the sit clip puts
 * the hips this far behind the root, and lifting the root by `up` puts the seat of the trousers on a 0.46 m seat.
 */
function human(body: 'm' | 'f', style: string, hair: string | readonly string[], source: string, bodyMaterial: RegExp, seat: { back: number; up: number }): CharacterBuild {
  return {
    id: `human-${body}-${style}`,
    profileName: `human-${body}`,
    profileFile: `human-${body}-${HAIR_STYLES[body][0][0]}.glb`,
    source,
    keepJoint: (name) => !HUMAN_DROP.test(name),
    targetHeight: HUMAN_HEIGHT,
    triangles: 6000,
    // a buzzed cut is a thin cap over the scalp: simplified, it opens holes that show the skin (P10-30)
    keepWhole: /^Hair_Buzzed/,
    bake: {
      regions: HUMAN_REGIONS,
      materials: [
        [/^MI_Hair/, ['hair']],
        [/^MI_Eyes/, ['eyes', 'sclera']],
        [bodyMaterial, ['skin', 'bottom']],
      ],
      // long sleeves and trousers; neck, head and hands stay skin. The head and neck are skin by joint, not by texel: the
      // face texture's dark lips and eye corners are nearer the trouser colour than the skin colour, and read as navy holes
      // (P10-30, seen in the close-ups of the beard). The hands and fingers are too (P10-36): a dark texel on the male hand
      // snapped to the trouser colour and left a dark patch on a finger. Where two of these meet (the neckline, the hem, the
      // wrists, the ankles) the pipeline cuts along the contour where their joint weights are equal, so each edge is smooth.
      clothes: {
        material: bodyMaterial,
        joints: [
          [/^(Head|neck_|hand_|thumb|index|middle|ring|pinky)/, 'skin'],
          [/^(spine_|clavicle_|upperarm_|lowerarm_)/, 'top'],
          [/^(pelvis|thigh_|calf_)/, 'bottom'],
          [/^(foot_|ball_)/, 'shoes'],
        ],
      },
      tint: ['top'],
      slots: HUMAN_SLOTS,
      paint: HUMAN_PAINT,
    },
    hair: { source: 'ubc-hair', file: hair, bone: 'Head' },
    anim: {
      source: 'universal-animation-library',
      bones: UAL_TO_UBC,
      hips: ['DEF-hips', 'pelvis'],
      clips: ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sitting_Idle_Loop', 'Idle_Talking_Loop', 'Dance_Loop'],
    },
    profile: {
      seat,
      clips: { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', sit: 'Sitting_Idle_Loop', yes: 'Idle_Talking_Loop', dance: 'Dance_Loop', ...HUMAN_STRIDE },
      bones: {
        hips: 'pelvis',
        spine: 'spine_01',
        chest: 'spine_03',
        neck: 'neck_01',
        head: 'Head',
        upperArmL: 'upperarm_l',
        lowerArmL: 'lowerarm_l',
        handL: 'hand_l',
        upperArmR: 'upperarm_r',
        lowerArmR: 'lowerarm_r',
        handR: 'hand_r',
        upperLegL: 'thigh_l',
        lowerLegL: 'calf_l',
        upperLegR: 'thigh_r',
        lowerLegR: 'calf_r',
      },
      tintSlots: ['top', 'skin', 'hair'],
      arms: HUMAN_ARMS,
    },
  };
}

/**
 * Stride matching (P10-29): the ground speed (office m/s: the clip's foot travel times the profile's scale) that the walk
 * and run clips cover, so the renderer plays them at (real speed / this). Set by hand from a measurement (the sole's travel
 * during the stance, both feet averaged: test/characters.test.ts measures it with the three mixer and asserts these
 * within 10%). The subagent's 0.86 scale is applied at runtime, not here. Human walks are rounded up a little (measured
 * 0.89 to 0.91): at 0.9 the sim's 1.6 m/s would sit on the renderer's clamp (STRIDE_MAX) for nearly every walker. The human
 * jog clip is a long-striding run (measured 5.3 m/s; the sim runs at 3): 5.0 lets the sim's speed land on the floor of
 * the clamp (STRIDE_MIN) instead of under it.
 */
const ROBOT_STRIDE = { walkSpeed: 1.15, runSpeed: 2.1 };
const HUMAN_STRIDE = { walkSpeed: 0.95, runSpeed: 5.0 };

const ROBOT_FINGERS = /^(Middle|Thumb|Index|Ring|Palm1|Palm3)/;

export const CHARACTERS: CharacterBuild[] = [
  {
    id: 'robot',
    source: 'robot-expressive',
    keepJoint: (name) => !ROBOT_FINGERS.test(name),
    targetHeight: 1.2,
    profile: {
      // the sit clip puts the hips 0.18 m behind the root and the body's underside 0.23 m above it (P10-07, measured)
      seat: { back: 0.18, up: 0.235 },
      clips: { idle: 'Idle', walk: 'Walking', run: 'Running', sit: 'Sitting', wave: 'Wave', yes: 'Yes', no: 'No', thumbsUp: 'ThumbsUp', dance: 'Dance', jump: 'Jump', ...ROBOT_STRIDE },
      holdClips: ['sit'],
      bones: {
        hips: 'Hips',
        spine: 'Abdomen',
        chest: 'Torso',
        neck: 'Neck',
        head: 'Head',
        upperArmL: 'UpperArm.L',
        lowerArmL: 'LowerArm.L',
        handL: 'Palm2.L',
        upperArmR: 'UpperArm.R',
        lowerArmR: 'LowerArm.R',
        handR: 'Palm2.R',
        upperLegL: 'UpperLeg.L',
        lowerLegL: 'LowerLeg.L',
        upperLegR: 'UpperLeg.R',
        lowerLegR: 'LowerLeg.R',
      },
      tintSlots: ['Main'],
    },
  },
  ...HAIR_STYLES.m.map(([style, file]) => human('m', style, file, 'ubc-male', /Superhero_Male/, { back: 0.285, up: 0.04 })),
  ...HAIR_STYLES.f.map(([style, file]) => human('f', style, file, 'ubc-female', /Superhero_Female/, { back: 0.29, up: 0.04 })),
];
