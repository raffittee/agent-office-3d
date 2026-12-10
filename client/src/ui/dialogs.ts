// Settings (the theme picker, P4-09, the world options and the Boss, P10-13) and the help/shortcuts dialog (P2-10).
import { t } from '../../../shared/i18n';
import { BOSS_BODIES, NAME_MAX, checkName, type BossBody, type BossLook, type Profile } from '../../../shared/profile';
import { seedOf } from '../core/boss/boss';
import { loadProfile, saveProfile } from '../net/profile';
import type { WorldApi, WorldSettings } from '../render3d/world';
import { themes, type ThemeEntry } from '../themes/registry';
import { notificationState, type Alerts } from './alerts';
import { BODY_CHOICES, HAIR_SWATCHES, hairStyleChoices, OUTFIT_SWATCHES, shuffleLook, swatchIndex, withBody, type Swatch } from './boss-look';
import { button, el, inertOthers, prefs } from './dom';

export const SETTINGS_KEY = 'world';

export function modal(title: string, body: HTMLElement[], onClose: () => void): HTMLElement {
  const back = el('div', 'ui-modal-back');
  const box = el('div', 'ui-modal');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', title);
  const close = button(t('Close'), t('Close (Esc)'), onClose);
  close.style.float = 'right';
  box.append(close, el('h2', '', title), ...body);
  back.append(box);
  back.addEventListener('click', (e) => {
    if (e.target === back) onClose();
  });
  // keep Tab inside the dialog
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusable = [...box.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
  // While the dialog is open the rest of the UI (the HUD, the Requests panel, the anchored card, the panels) is inert, so
  // it can't be clicked or tabbed to behind the backdrop. Focus goes back where it was when the dialog closes, after
  // the page is live again.
  const before = document.activeElement as HTMLElement | null;
  let undoInert: (() => void) | null = null;
  const obs = new MutationObserver(() => {
    if (back.isConnected) return;
    obs.disconnect();
    undoInert?.();
    // body = nothing had the focus: the office canvas is the natural place
    const target = before && before !== document.body && before.isConnected ? before : document.getElementById('world');
    target?.focus?.({ preventScroll: true });
  });
  // the caller appends the dialog right after this returns: watch only its parent's children
  queueMicrotask(() => {
    const parent = back.parentElement;
    if (!parent) return;
    undoInert = inertOthers(parent, back);
    obs.observe(parent, { childList: true });
  });
  setTimeout(() => close.focus(), 0);
  return back;
}

function select<T extends string>(label: string, value: T, options: [T, string][], onChange: (v: T) => void): HTMLElement {
  const row = el('label', 'ui-field');
  const s = el('select');
  for (const [v, text] of options) {
    const o = el('option', '', text);
    o.value = v;
    o.selected = v === value;
    s.append(o);
  }
  s.addEventListener('change', () => onChange(s.value as T));
  row.append(label, s);
  return row;
}

function toggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const row = el('label', 'ui-field');
  const c = el('input');
  c.type = 'checkbox';
  c.checked = value;
  c.addEventListener('change', () => onChange(c.checked));
  row.append(label, c);
  return row;
}

/** A theme's card: its thumbnail, or a swatch drawn from its colors when the pack has none. */
function themeCard(entry: ThemeEntry, selected: boolean, onPick: () => void): HTMLElement {
  const look = entry.look;
  const card = el('button', `ui-theme${selected ? ' is-selected' : ''}`);
  card.type = 'button';
  card.title = look.pack.description ?? look.name;
  card.setAttribute('aria-pressed', String(selected));
  const pic = el('span', 'ui-theme-pic');
  const swatch = () => {
    const room = look.roomTheme(0);
    const floor = look.floor('room', 'marble').color;
    pic.style.background = `linear-gradient(180deg, ${look.background} 0 18%, ${room.wall.base} 18% 46%, ${room.wall.trim} 46% 49%, ${floor} 49% 100%)`;
    const dots = el('span', 'ui-theme-dots');
    for (let s = 0; s < 4; s++) {
      const d = el('i');
      d.style.background = look.roomTheme(s).accent;
      dots.append(d);
    }
    pic.replaceChildren(dots);
  };
  if (entry.thumbnail) {
    const img = el('img');
    img.src = entry.thumbnail;
    img.alt = '';
    img.loading = 'lazy';
    // a thumbnail that fails to load (missing file, a browser without WebP) falls back to the swatch
    img.addEventListener('error', swatch, { once: true });
    pic.append(img);
  } else swatch();
  card.append(pic, el('span', 'ui-theme-name', look.name));
  card.addEventListener('click', onPick);
  return card;
}

function themePicker(world: WorldApi, set: (patch: Partial<WorldSettings>) => void): HTMLElement {
  const wrap = el('div', 'ui-themes');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', t('Theme'));
  const render = () => {
    const current = world.theme().look.id;
    wrap.replaceChildren(
      ...themes().map((entry) =>
        themeCard(entry, entry.look.id === current, () => {
          set({ theme: entry.look.id });
          render();
        }),
      ),
    );
  };
  render();
  return wrap;
}

function slider(label: string, value: number, onChange: (v: number) => void): HTMLElement {
  const row = el('label', 'ui-field');
  const r = el('input');
  r.type = 'range';
  r.min = '0';
  r.max = '100';
  r.step = '5';
  r.value = String(Math.round(value * 100));
  r.addEventListener('change', () => onChange(Number(r.value) / 100));
  row.append(label, r);
  return row;
}

/** Sounds (P6-05) and notifications (P6-06): all off by default. */
function alertSettings(alerts: Alerts): HTMLElement[] {
  const a = alerts.get();
  const sounds = el('div', 'ui-subfields');
  const setSounds = (patch: Partial<typeof a.sounds>, sample = true) => {
    alerts.set({ sounds: { ...alerts.get().sounds, ...patch } });
    if (sample) alerts.preview('pop');
  };
  sounds.append(
    slider(t('Volume'), a.sounds.volume, (v) => setSounds({ volume: v })),
    toggle(t('Alerts (someone needs you, something finished)'), a.sounds.alerts, (v) => {
      setSounds({ alerts: v }, false);
      if (v) alerts.preview('chime');
    }),
    toggle(t('Typing'), a.sounds.keys, (v) => setSounds({ keys: v }, false)),
    toggle(t('Elevator'), a.sounds.elevator, (v) => {
      setSounds({ elevator: v }, false);
      if (v) alerts.preview('elevator');
    }),
    toggle(t('Games (ping-pong, arcade)'), a.sounds.social, (v) => setSounds({ social: v }, false)),
  );
  sounds.hidden = !a.sound;
  const note = el('p', 'ui-empty');
  const showState = () => {
    const st = notificationState();
    note.textContent =
      st === 'denied' ? t('The browser blocks notifications for this page; allow them in the site settings.') : st === 'unsupported' ? t('This browser has no notifications.') : '';
    note.hidden = !note.textContent;
  };
  showState();
  return [
    toggle(t('Sounds'), a.sound, (v) => {
      alerts.set({ sound: v });
      sounds.hidden = !v;
      if (v) alerts.preview('pop');
    }),
    sounds,
    toggle(t('Browser notification when an agent needs you (tab in the background)'), a.browserNotifications, (v) => {
      alerts.set({ browserNotifications: v });
      if (v) void alerts.enableBrowserNotifications().then(showState);
      else showState();
    }),
    note,
  ];
}

/** A colour select over a swatch list, with a chip showing the colour. A hand-edited colour shows as "Custom". */
function swatchSelect(label: string, list: readonly Swatch[], value: string, onChange: (color: string) => void): { row: HTMLElement; set(color: string): void; select: HTMLSelectElement } {
  const row = el('label', 'ui-field');
  const right = el('span', 'ui-swatch-pick');
  const chip = el('span', 'ui-swatch');
  chip.setAttribute('aria-hidden', 'true');
  const s = el('select');
  const set = (color: string) => {
    const i = swatchIndex(list, color);
    const options = list.map((sw) => [sw.color, t(sw.name)] as const);
    s.replaceChildren(
      ...(i < 0 ? [[color, t('Custom ({0})', [color])] as const] : []).concat(options).map(([v, text]) => {
        const o = el('option', '', text);
        o.value = v;
        return o;
      }),
    );
    s.value = i < 0 ? color : list[i]!.color;
    chip.style.background = color;
  };
  s.addEventListener('change', () => {
    chip.style.background = s.value;
    onChange(s.value);
  });
  set(value);
  right.append(chip, s);
  row.append(label, right);
  return { row, set, select: s };
}

/** A plain select row: a label and a list of (value, text) choices. `set` picks the value that is shown. */
function choiceSelect(label: string, choices: readonly (readonly [string, string])[], onChange: (value: string) => void): { row: HTMLElement; select: HTMLSelectElement; fill(choices: readonly (readonly [string, string])[], value: string): void } {
  const row = el('label', 'ui-field');
  const s = el('select');
  const fill = (list: readonly (readonly [string, string])[], value: string) => {
    s.replaceChildren(
      ...list.map(([v, text]) => {
        const o = el('option', '', text);
        o.value = v;
        return o;
      }),
    );
    s.value = value;
  };
  fill(choices, choices[0]?.[0] ?? '');
  s.addEventListener('change', () => onChange(s.value));
  row.append(label, s);
  return { row, select: s, fill };
}

/** Is this a name the server will take (1 to NAME_MAX printable characters once trimmed)? */
function nameProblem(raw: string): string | null {
  return checkName(raw).ok ? null : t('Enter a name of 1 to {0} characters, without invisible or direction-changing characters.', [NAME_MAX]);
}

/**
 * Settings → Boss (P10-13): who the Boss is (name) and how they look (body, hairstyle, outfit and hair colour; "Shuffle
 * look" picks a new outfit and hair colour). The profile loads from the server each time Settings opens; saving PUTs /api/profile and, once the server
 * has it, puts the new Boss in the office. Nothing here reads account data.
 */
function bossSettings(world: WorldApi, showBoss: boolean, set: (patch: Partial<WorldSettings>) => void): HTMLElement[] {
  const wrap = el('form', 'ui-boss');
  wrap.noValidate = true;
  wrap.setAttribute('aria-busy', 'true');
  const status = el('p', 'ui-boss-status', t('Loading the profile…'));
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  // errors are announced at once (role=alert); progress and success are polite
  const failure = el('div', 'ui-boss-status err');
  failure.setAttribute('role', 'alert');
  failure.hidden = true;
  const failureText = el('span');
  const retry = button(t('Retry'), t('Load the Boss profile again'), () => load());
  failure.append(failureText, ' ', retry);
  let profile: Profile | null = null;
  let look: BossLook | null = null;

  const nameRow = el('label', 'ui-field');
  const name = el('input', 'ui-input');
  name.type = 'text';
  name.maxLength = NAME_MAX;
  name.autocomplete = 'off';
  name.spellcheck = false;
  name.required = true;
  name.id = 'ui-boss-name';
  const nameErr = el('p', 'ui-field-error');
  nameErr.id = 'ui-boss-name-error';
  nameErr.hidden = true;
  name.setAttribute('aria-describedby', nameErr.id);
  nameRow.append(t('Name'), name);
  // the body, and the hair styles of that body (a different list for each); the hair colour is below
  const bodyChoices = BODY_CHOICES.map((c) => [c.body, t(c.name)] as const);
  const styleChoices = (body: BossBody) => hairStyleChoices(body).map((c) => [String(c.index), t(c.name)] as const);
  const body = choiceSelect(t('Body'), bodyChoices, (v) => {
    if (!look || !BOSS_BODIES.includes(v as BossBody)) return;
    look = withBody(look, v as BossBody);
    style.fill(styleChoices(look.body), String(look.hair));
  });
  const style = choiceSelect(t('Hairstyle'), styleChoices('m'), (v) => {
    if (look) look = { ...look, hair: Number(v) };
  });
  const outfit = swatchSelect(t('Outfit colour'), OUTFIT_SWATCHES, OUTFIT_SWATCHES[0]!.color, (c) => {
    if (look) look = { ...look, outfit: c };
  });
  const hair = swatchSelect(t('Hair colour'), HAIR_SWATCHES, HAIR_SWATCHES[0]!.color, (c) => {
    if (look) look = { ...look, hairColor: c };
  });
  const shuffle = button(t('Shuffle look'), t('Pick a new outfit and hair colour'), () => {
    if (!look) return;
    look = shuffleLook(look);
    outfit.set(look.outfit);
    hair.set(look.hairColor);
    say(t('New look picked. Save to keep it.'));
  });
  const save = el('button', 'ui-btn on', t('Save'));
  save.type = 'submit';
  const actions = el('div', 'ui-boss-actions');
  actions.append(shuffle, save);
  const fields = [name, body.select, style.select, outfit.select, hair.select, shuffle, save];
  const busy = (on: boolean) => {
    wrap.setAttribute('aria-busy', String(on));
    for (const f of fields) f.disabled = on;
  };
  const say = (text: string, error = false) => {
    status.hidden = error;
    status.textContent = error ? '' : text;
    failure.hidden = !error;
    failureText.textContent = error ? text : '';
    retry.hidden = true;
  };
  const showNameError = (problem: string | null) => {
    nameErr.textContent = problem ?? '';
    nameErr.hidden = !problem;
    name.setAttribute('aria-invalid', String(!!problem));
  };
  name.addEventListener('input', () => {
    if (name.getAttribute('aria-invalid') === 'true') showNameError(nameProblem(name.value));
  });

  const showBodyAndStyle = (l: BossLook) => {
    body.select.value = l.body;
    style.fill(styleChoices(l.body), String(l.hair));
  };

  // loadProfile falls back to the cache and the defaults, so it should never reject; if it does, the form says so and
  // offers a retry instead of staying disabled for good
  const load = () => {
    busy(true);
    say(t('Loading the profile…'));
    loadProfile().then(
      (p) => {
        profile = p;
        look = { ...p.look };
        name.value = p.name;
        showBodyAndStyle(look);
        outfit.set(look.outfit);
        hair.set(look.hairColor);
        busy(false);
        say('');
      },
      () => {
        wrap.setAttribute('aria-busy', 'false');
        say(t('Could not load the Boss profile. Check that the office server is running, then retry.'), true);
        retry.hidden = false;
      },
    );
  };
  load();

  wrap.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!profile || !look) return;
    const problem = nameProblem(name.value);
    showNameError(problem);
    if (problem) {
      name.focus();
      return;
    }
    busy(true);
    say(t('Saving…'));
    saveProfile({ ...profile, name: name.value.trim(), look })
      .then((saved) => {
        profile = saved;
        look = { ...saved.look };
        name.value = saved.name;
        showBodyAndStyle(look);
        world.setBoss(saved.name, saved.look, seedOf(saved.ownerId));
        say(t('Saved. The Boss is {0}.', [saved.name]));
      })
      .catch((err: unknown) => {
        say(t('Could not save: {0}. Check that the office server is running, then try again.', [err instanceof Error ? err.message : String(err)]), true);
      })
      .finally(() => busy(false));
  });

  wrap.append(nameRow, nameErr, body.row, style.row, outfit.row, hair.row, actions, status, failure);
  return [toggle(t('Show the Boss'), showBoss, (v) => set({ showBoss: v })), wrap];
}

/**
 * Settings → Privacy (P10-25): hide project names, and reset what this browser keeps. Resetting clears this app's
 * localStorage (the settings, the alert preferences, the cached Boss profile) and reloads; the server's profile.json is
 * not touched, so the Boss comes back from the server with its name and look.
 */
function privacySettings(hideProjectNames: boolean, set: (patch: Partial<WorldSettings>) => void): HTMLElement[] {
  const note = el('p', 'ui-note', t('Rooms are drawn as “Room 1”, “Room 2” and so on instead of the project name, in the office, the list, the details and the notifications. Paths are left out. The git branch is left out too. Task titles, commands and file names the agents work on still show.'));
  const reset = button(t('Reset local data'), t('Forget this browser’s saved settings and reload'), () => {
    const ok = confirm(t('Reset local data? This clears the settings this browser saved (the theme, the options, the sounds and the cached Boss profile) and reloads the page. The Boss profile saved on the office server is not touched.'));
    if (!ok) return;
    prefs.clearAll();
    location.reload();
  });
  const resetNote = el('p', 'ui-note', t('Clears only what this browser saved. The profile kept by the office server (the Boss’s name and look) stays.'));
  return [toggle(t('Hide project names'), hideProjectNames, (v) => set({ hideProjectNames: v })), note, reset, resetNote];
}

/** The night brightness option closest to a stored value. */
function nightKey(v: number): '0.4' | '0.6' | '0.85' | '1' {
  const opts = [0.4, 0.6, 0.85, 1] as const;
  let best: (typeof opts)[number] = 0.85;
  for (const o of opts) if (Math.abs(o - v) < Math.abs(best - v)) best = o;
  return String(best) as '0.4' | '0.6' | '0.85' | '1';
}

export function openSettings(root: HTMLElement, world: WorldApi, alerts?: Alerts): () => void {
  const o = world.getOptions();
  const set = (patch: Partial<WorldSettings>) => {
    world.setOptions(patch);
    prefs.set(SETTINGS_KEY, world.getOptions());
  };
  const close = () => back.remove();
  const back = modal(
    t('Settings'),
    [
      el('h3', 'ui-section', t('Theme')),
      themePicker(world, set),
      el('h3', 'ui-section', t('Office')),
      toggle(t('Show names'), o.showNames, (v) => set({ showNames: v })),
      select(t('Activity bubbles'), o.bubbles, [
        ['all', t('All')],
        ['important', t('Important only')],
        ['none', t('None')],
      ], (v) => set({ bubbles: v })),
      select(t('Idle agents wander'), o.liveliness, [
        ['calm', t('Rarely')],
        ['normal', t('Sometimes')],
        ['lively', t('Often')],
      ], (v) => set({ liveliness: v })),
      toggle(t('Camera follows the selected agent'), o.followSelected, (v) => set({ followSelected: v })),
      select(t('Characters'), o.characters, [
        ['humans', t('People')],
        ['robots', t('Robots')],
        ['capsules', t('Simple shapes')],
      ], (v) => set({ characters: v })),
      select(t('Day and night'), o.daylight, [
        ['auto', t('Follow the local time')],
        ['day', t('Always day')],
        ['night', t('Always night')],
      ], (v) => set({ daylight: v })),
      select(t('Brightness at night'), nightKey(o.nightBrightness), [
        ['0.4', t('Dark')],
        ['0.6', t('Dim')],
        ['0.85', t('Comfortable')],
        ['1', t('As bright as day')],
      ], (v) => set({ nightBrightness: Number(v) })),
      select(t('Seasonal decorations'), o.season, [
        ['auto', t('Follow the calendar')],
        ['none', t('Off')],
        ['halloween', t('Halloween')],
        ['holiday', t('Holidays')],
      ], (v) => set({ season: v })),
      select(t('Motion'), o.motion, [
        ['auto', t('Follow the system')],
        ['reduce', t('Reduce')],
        ['full', t('Full')],
      ], (v) => set({ motion: v })),
      select(t('Graphics quality'), o.graphics, [
        ['auto', t('Automatic')],
        ['low', t('Low: no shadows')],
        ['medium', t('Medium: shadows')],
        ['high', t('High: sharper shadows')],
      ], (v) => {
        set({ graphics: v });
        // the renderer is set up once: a new quality needs a fresh page
        location.reload();
      }),
      select(t('Walls in front'), o.cutaway, [
        ['cut', t('Cut down')],
        ['hide', t('Hidden')],
      ], (v) => set({ cutaway: v })),
      el('h3', 'ui-section', t('Boss')),
      ...bossSettings(world, o.showBoss, set),
      ...(alerts ? [el('h3', 'ui-section', t('Sounds and notifications')), ...alertSettings(alerts)] : []),
      el('h3', 'ui-section', t('Privacy')),
      ...privacySettings(o.hideProjectNames, set),
    ],
    close,
  );
  root.append(back);
  return close;
}

const KEYS: [string, string][] = [
  ['Drag', 'Move around'],
  ['Wheel / pinch', 'Zoom'],
  ['Right-drag, Q / E', 'Turn by 90°'],
  ['W A S D, arrows', 'Move the camera'],
  ['+ / −', 'Zoom in / out'],
  ['F', 'Frame the whole office'],
  ['Click', 'Select an agent or a room; a waiting agent also opens its request next to it'],
  ['Esc', 'Close the top dialog, else the request next to an agent, else stop walking the Boss, else show the panels, else clear the selection (one per press)'],
  ['/', 'Search agents and rooms'],
  ['G', 'Walk the Boss yourself: click the floor to send it there (60 s without input hands it back)'],
  ['H', 'Ambient mode: hide the panels and just watch'],
  ['J', 'Next agent that needs you, and open its request'],
  ['L', 'Collapse or expand the list'],
  ['N', 'Names on / off'],
  ['B', 'Cycle bubbles: all, important, none'],
  [',', 'Settings'],
  ['?', 'This help'],
];

export function openHelp(root: HTMLElement): () => void {
  const grid = el('div', 'ui-keys');
  for (const [k, what] of KEYS) {
    const keys = el('span');
    const alts = k.length > 1 ? k.split(/\s*,\s*/) : [k];
    alts.forEach((alt, i) => {
      if (i) keys.append(' ');
      keys.append(el('kbd', '', alt));
    });
    grid.append(keys, el('span', '', t(what)));
  }
  const intro = el(
    'p',
    '',
    t('Each project with an open session is a room. Each agent sits and types while it works, raises a hand when it needs you, and wanders off when idle. Subagents carry their result to their parent before leaving.'),
  );
  intro.style.fontSize = '13px';
  const close = () => back.remove();
  const back = modal(t('Help'), [intro, grid], close);
  root.append(back);
  return close;
}
