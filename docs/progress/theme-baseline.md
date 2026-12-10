# Theme refresh baseline (P10-10)

Measured before any pack was touched, with the per-theme golden loop of `scripts/shot.mjs`: the mock office (seed 7, 8
sessions), panels hidden, 1600x900, software WebGL, mean brightness 0..255 of the building's own pixels (the sky is
skipped). `modern` is the reference and keeps its floors (140 / 140 / 90 / 55).

| Theme | 08:00 | 13:30 | 18:30 | 22:30 |
| --- | --- | --- | --- | --- |
| modern | 162 | 161 | 112 | 73 |
| cabin | 146 | 151 | 97 | 58 |
| industrial | 82 | 80 | 62 | 43 |
| startup | 173 | 173 | 121 | 77 |
| traditional | 145 | 144 | 100 | 65 |

The table above was shot on 10 December, so the **holiday overlay was on** (rugs, wall tint, trees). It moves the means
only slightly, but the calendar must not decide a CI result, so the golden shots now force `season=none`. The same
original packs re-measured with `season=none` (the numbers the refresh is judged against):

| Theme | 08:00 | 13:30 | 18:30 | 22:30 |
| --- | --- | --- | --- | --- |
| modern | 164 | 163 | 114 | 75 |
| cabin | 151 | 154 | 100 | 61 |
| industrial | 85 | 84 | 66 | 46 |
| startup | 177 | 177 | 121 | 77 |
| traditional | 145 | 146 | 101 | 65 |

## What clashed with the clay-day / lamplight rules and the people

- **cabin.** The wood presets render far more saturated than their hex values (plank floors and wall panels read as
  orange-brown), under a warm tinted fill and sun. The room is dark and heavy by day, and the contrast between the dark
  beams, walls and floor is harsh. Seated people hold up only because the carpets are a dark red.
- **industrial.** The darkest pack by far (80 at midday against modern's 161). The concrete floors (`#7e7d79` to
  `#9a9993`) render nearly black-olive, the trim and the metal kit are `#2b2b2b`-black, and the background around the
  building is a dim grey, so the day looks like dusk. The brick walls are saturated red-orange. A dark shirt on the
  floor is lost, and the lockers and cabinets are black blocks.
- **startup.** Pure-white walls clip to white under a white sun (no clay softness), the wood floor is saturated orange,
  and the chairs and the vending machine are a hot pink (`#ff4f8b`, only ΔE 22 from the reserved "needs you" magenta)
  that dilutes the alert. At night the only warm light comes from a few lamps and the pink neon.
- **traditional.** Grey-purple carpet with navy cubicle panels and navy chairs: a dark seat and dark shirts sit on a
  dark floor and vanish. The dark wainscot adds weight, and the fluorescent light at night is a cold white pool, not
  lamplight.

## After the refresh (round 1, `season=none`, mean brightness 0..255 at 08:00 / 13:30 / 18:30 / 22:30)

| Theme | Before | After | Floor |
| --- | --- | --- | --- |
| modern | 164 / 163 / 114 / 75 | 164 / 163 / 114 / 75 | 140 / 140 / 90 / 55 |
| cabin | 151 / 154 / 100 / 61 | 163 / 163 / 109 / 69 | 143 / 142 / 95 / 60 |
| industrial | 85 / 84 / 66 / 46 | 148 / 148 / 103 / 69 | 130 / 130 / 90 / 60 |
| startup | 177 / 177 / 121 / 77 | 174 / 175 / 122 / 79 | 153 / 154 / 107 / 69 |
| traditional | 145 / 146 / 101 / 65 | 161 / 163 / 114 / 75 | 141 / 143 / 100 / 66 |

(Re-measured on the merged branch with `npm run shot -- --themes --golden`.)
