# Art direction (P10-02)

**Status:** round 1 shipped on 2026-12-09, waiting for the owner's review. The owner gets two rounds at most
([design §4](superpowers/specs/2026-12-09-virtual-world-v2-design.md)).

Agent Office v2 is a cozy diorama, not a dashboard. Two moods share one token set:

- **Clay day:** a handmade model on a sunny table. Cream, sage and terracotta, matte surfaces and rounded shapes.
- **Lamplight night:** the same office after hours. Deep blue-grey, with warm lamp-amber light.

One colour sits outside both moods: the **"needs you" hue**. Only an agent waiting for you may wear it.

## Round 1: what to judge

| What | Shot |
| --- | --- |
| The office at 08:00, 13:30, 18:30 and 22:30 (panels hidden) | [08:00](progress/shots/p10-02-round1-golden-0800.png) · [13:30](progress/shots/p10-02-round1-golden-1330.png) · [18:30](progress/shots/p10-02-round1-golden-1830.png) · [22:30](progress/shots/p10-02-round1-golden-2230.png) |
| The UI, clay day (system light mode), someone needs you | [ui-light](progress/shots/p10-02-round1-ui-light.png) |
| The UI, lamplight night (system dark mode), at 22:30 | [ui-dark](progress/shots/p10-02-round1-ui-dark.png) |
| Settings → Boss, just after a save | [light](progress/shots/p10-02-round1-boss-editor-light.png) · [dark](progress/shots/p10-02-round1-boss-editor-dark.png) |

Round 1 changes the UI layer (panels, chips, bubbles, toasts, the monitors' "needs you" screen) and the Boss. The 3D
office looks the same as after P10-19, apart from the Boss's outfit and its missing badge. The 3D materials move
towards clay in P10-05 and P10-10.

Questions for the owner:

1. Is the cream warm enough, or too yellow?
2. Is terracotta right for selection and focus, or should it be sage?
3. Does the magenta-pink read as "needs you" at a glance, in both modes?

## The palettes

Source of truth: [`client/src/ui/tokens.ts`](../client/src/ui/tokens.ts). At startup, `installTokens()` writes each key
as a CSS custom property on `<html>` (`textMuted` → `--text-muted`). It picks the palette from `prefers-color-scheme`,
and a forced `data-theme="light|dark"` on `<html>` wins over the system. `styles.css` and `ui.css` only use the
properties. The renderer imports the same values (the overlay, the monitors and the status dots).

| Token | Clay day | Lamplight night | Use |
| --- | --- | --- | --- |
| `bg` | `#efe6d8` cream clay | `#191e26` deep blue-grey | the page |
| `panel` | `#fbf6ee` | `#222833` | panels, cards, dialogs (floating panels at 94%: `--panel-glass`) |
| `text` | `#2d2722` | `#f1e8da` warm cream | body text |
| `textMuted` | `#6a5f55` | `#aaa196` | secondary text |
| `accent` | `#a84a2a` terracotta | `#e0a458` lamp amber | selection, focus rings, pressed toggles |
| `accentText` | `#ffffff` | `#2a1c0a` | text on `accent` |
| `alert` | `#cf2f8b` | `#cf2f8b` | **reserved**: "needs you" |
| `alertText` | `#ffffff` | `#ffffff` | text on `alert` |
| `ok` | `#4f7a52` sage | `#8fb58c` sage | success, connected |
| `warn` | `#8a5a00` | `#e6b45e` | warning text and toasts |
| `danger` | `#b3261e` | `#ff8a80` | error text |
| `line` | `rgba(45,39,34,.14)` | `rgba(241,232,218,.14)` | borders |
| `shadow` | warm, soft | deep | panel shadow |

### Contrast (WCAG 2.1 AA, tested in `tokens.test.ts`)

| Pair | Clay day | Lamplight night |
| --- | --- | --- |
| `text` on `bg` / `panel` | 11.9 / 13.7 | 13.8 / 12.2 |
| `textMuted` on `bg` / `panel` | 5.0 / 5.8 | 6.6 / 5.8 |
| `accentText` on `accent` | 5.7 | 7.6 |
| `alertText` on `alert` | 4.7 | 4.7 |
| `alert` on `panel` (non-text, 3:1) | 4.4 | 3.1 |

The test checks text pairs at ≥ 4.5:1. The alert, accent and `ok` must stand out from panels at ≥ 3:1. Warning and
error text are held to ≥ 4.5:1 on both `bg` and `panel`.

## The reserved "needs you" hue

`ALERT_HUE = #cf2f8b`, a magenta-pink, the same in both palettes. `ALERT_GLOW = #e77bb8` is a lighter step, used only
for the blink of the "needs you" monitor.

**Why it moved off orange.** The old alert orange (`#e0861f`, and `#ffb347` on bubbles) sat next to Claude Code's badge
(`#d97757`) and the industrial theme's accent (`#d97a2b`). A busy Claude office looked like it was always asking for
something. The overview left this open, and the design settled it: "the alert hue moves, not the badge". The plan's
starting point, `#e8467c`, was only ΔE 7.2 from the startup theme's hot pink (`#ff4f8b`), so it moved further, to
`#cf2f8b`. It is dark enough for white text (4.7:1) and bright enough to stand out from the night panel (3.1:1).

**Distance (CIE76 ΔE in Lab; ≥ 12 required).** The nearest colours are:

- the startup accent `#ff4f8b`: **22.4**;
- the traditional room accent `#7a2e3a`: 44.4;
- the "waiting for a job" purple `#8a63c9`: 46;
- the error red `#e5484d`: 46;
- each provider badge (Claude Code `#d97757` 58.7, Gemini CLI `#4285f4` 71.7, Codex `#10a37f` 114.5, custom `#a77bf3` 50.3, unknown
  `#888888` 69.6).

### Rules

1. **Only "needs you" wears the alert hue.** That covers:
   - the waiting status (sidebar dots, the "N needs you" chip, the drawer badge);
   - the hand-raised bubble over the agent;
   - the request card's stripe;
   - the drawer's "Now" row while the agent waits;
   - the desktop shell's "N need you" pill;
   - the "needs you" monitor screen;
   - `alert`-level toasts. Nearly all of them are "needs you"; the rest are the room alarm effect.
2. **Nothing else may come close** (ΔE < 12):
   - `npm run theme:check` rejects a theme's `palette.accent` or any `roomVariants[].accent` that does
     (`scripts/themes/check.ts`, `alertClashes`);
   - `test/alert-hue.test.ts` checks every adapter's badge colour;
   - `boss-look.test.ts` checks the Boss's outfit swatches, so the Boss never reads as an alert;
   - `tokens.test.ts` checks the accent, `ok`, `warn` and `danger`.
3. **Status markers stay unlit and screen-sized.** Bubbles and labels are DOM overlay, outside the day/night grading,
   so the alert looks the same at 13:30 and 22:30.
4. **Motion is optional.** The alert bubble's pulse stops under `prefers-reduced-motion`. Colour and the raised-hand icon carry
   the meaning without it.
5. **Colour is never the only signal.** "Needs you" always comes with text ("needs you", the request) and the raised-hand icon.

## Icons and the first-run layout (P10-31, P10-32)

- **Icons.** The panels use one inline SVG set (`client/src/ui/icon-set.ts`, drawn by `icons.ts`): stroke-based on a
  24 px grid, `currentColor`, so they follow the palette and both moods. An icon is decoration (`aria-hidden`); the button
  or text next to it carries the name. Not icons, on purpose: the activity icons the server sends with each tool call
  (content from the tool table), the provider shape glyphs (a colour-blind cue next to the badge colour) and the
  typographic marks `· … × ✓ ›`. `test/ui-icons.test.ts` fails when an icon is missing or unused, or when a pictograph
  appears in `client/src/ui`.
- **Sidebar on a first run.** With no saved choice, the sidebar starts collapsed in a window narrower than 1100 px
  (`SIDEBAR_AUTO_COLLAPSE_BELOW`, `ui/layout-prefs.ts`) and open otherwise. Collapsing or expanding it (the chevron, or
  `L`) saves the choice under `agent-office:sidebar`, and a saved choice always wins. The automatic choice is not saved,
  so "Reset local data" brings it back.

## The Boss (P10-13)

- **Settings → Boss** edits the name (1 to 32 characters), the body (male or female, P10-35), the hairstyle (four for
  the male body, three for the female one), an outfit colour and a hair colour (8 swatches each, in
  `client/src/ui/boss-look.ts`). "Shuffle look" picks a new outfit and hair colour and keeps the rest. Switching body keeps
  the hairstyle number when the new body has it, else takes that body's last style. A profile saved before the body
  existed has none, and reads as male.
- Save sends `PUT /api/profile`. Once the server stores it, the office repaints the Boss. If the save fails, the form
  keeps your edits and says why.
- The Boss's seed is `hash32("boss:" + ownerId)`, so its look is the same in every tab.
- The outfit goes to the rig's tint slot (the robot's body colour, the human's top) and to the capsule torso. Hair
  colour shows on the capsule people only: the rigged models have one tint slot, so their hair stays as modelled
  (P10-08 adds tintable hair).
- The Boss wears no provider badge.

## Themes in v0.2 (P10-10, round 1 of 2)

The four packs besides `modern` were retuned to the same two moods: clay by day (matte, warm, soft contrast, nothing
near pure white or black) and lamplight by night (warm pools from each pack's own lamps, bulbs or lanterns over a quiet
dark). Each pack kept its character. Shots (the pack's own look, holiday overlay off, 13:30 and 22:30):
[cabin](progress/shots/p10-10-cabin-day.png) / [night](progress/shots/p10-10-cabin-night.png) ·
[industrial](progress/shots/p10-10-industrial-day.png) / [night](progress/shots/p10-10-industrial-night.png) ·
[startup](progress/shots/p10-10-startup-day.png) / [night](progress/shots/p10-10-startup-night.png) ·
[traditional](progress/shots/p10-10-traditional-day.png) / [night](progress/shots/p10-10-traditional-night.png).
The before numbers are in [theme-baseline.md](progress/theme-baseline.md).

| Pack | Idiom kept | What changed |
| --- | --- | --- |
| Cozy Cabin | wood, beams, lanterns, cacti | honey wood instead of saturated orange-brown; lighter trim and beams; neutral warm light; lighter rugs and chairs |
| Industrial Loft | brick, concrete, steel, Edison bulbs | the darkest pack by far: near-black concrete, trim and metal lifted to warm stone and mid greys, brick desaturated, beams and pipes taupe; the Edison pools carry the evening |
| Startup | open plan, neon, bright colours | pure white walls to warm cream, pale wood, lower and warmer sun; **the accent leaves pink for violet** (and coral, blue) so the only pink is "needs you" |
| Traditional Office | carpet, cubicles, plaster, tube lights | grey-purple carpet and navy cubicles and chairs lightened (dark shirts on a dark floor vanished); light warm wainscot; the tube fittings give warm-white light at night |

Rules the refresh settled (also in [themes.md](themes.md)):

- Kit and patterned-floor colours render about two stops darker than their hex. A mid-grey `#8a8f96` locker looks
  black, so every pack uses lighter values than its look suggests.
- Room-variant chairs and rugs stay lighter than the floor's darkest tone, so a seated person's shirt and skin are never
  lost against the floor, the rug or the chair (Review Focus 5 of the people-and-themes plan).
- Judge a pack with `?season=none`: the Halloween and holiday overlays tint walls and rugs and hide the pack. The golden
  shots force it, so the floors don't depend on the date.
- Floors per theme live in `GOLDEN_BY_THEME` (`scripts/shot.mjs`): about 12% below each pack's mean, never below 40.

Questions for the owner (round 1 of 2):

1. Cabin, industrial and traditional: warm and soft enough, or still too orange (the brick and wood presets render
   saturated whatever the hex)?
2. Startup: is violet neon, with coral and blue accents, right for "startup", or do you want the pink back (and accept a
   weaker "needs you")?
3. Traditional at night: do warm-white tube lights still read as an office, or do you want the cold fluorescent back?

## Next round

- P10-05: moved the default 3D materials towards clay. P10-10 (above) refreshed the four other packs; its round 2
  follows the owner's round-1 answers. `theme:check` keeps every accent off the alert hue.
- P10-11: a UI polish pass on these tokens (labels, the Boss chip, consistent panels).
