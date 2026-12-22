# Postmortem: design-kit parity check read kit parts the kit never shows

## Symptom

`tests/d5-nutrition.browser.mjs` failed at every width and scheme with
`#n-day .te-layer b: missing (kit false, app true)` (and `.te-layer i`), and at
1440 with `.s1-side .s1-nav button…: missing (kit false, app true)`. The app
side was fine; the kit side found no visible element.

## Root cause

Both misses sat in the design kit's state, not in the app.

- Meal layers: the kit's Nutrition screen opens on its "today" (1,337 of
  2,300 kcal). That leaves too little headroom for the big figure, so the level
  turns `te-level--high` and the light gets `padding-top: 12px + hero-h`
  (150 px). The three layers share the ~13 px left, each falls under the 15 px
  container query, and `.te-layer > div` goes `display: none`, so `b` and `i`
  have no client rects.
- Side rail: the kit draws `.s1-side` only inside `.phone.is-wide`, which is
  switched on by its "Laptop 1440" width toggle (`#s1w-wide`). The check opened
  `D2-app-shell/index.html#home` and read the rail without switching it, so the
  rail stayed `display: none`. `tests/d2-shell.browser.mjs` already flips the
  toggle; the new check did not copy that step.
- Side rail, non-current button: even with the rail shown, the kit's default
  "Opening screen" state draws only Home in the rail (`parts = [['home',
  'Home', 1]]` in `s1Home`), so `.s1-nav button:not([aria-current])` exists
  only in the kit's "Later steps" state. The first fix flipped the width
  toggle but never changed the state, so this pair still read `kit false`.

## Fix

The kit side of the check now taps the kit's Wed 9 Dec day (`data-id="5"`,
2,203 kcal over four meals), whose first layer is ~35 px tall and shows its
name and figure at full size, the same type the app shows for its first
layer. Before reading the rail it checks `#s1w-wide` and waits for the rail
button to be visible, reads the current button there, then picks the kit's
"Later steps" state (`#s1-pick-r`, value `later`), waits for a non-current
rail button and reads that one. Only the button itself is compared (box,
background, colour, type), not the `<small>Step n</small>` label the kit adds
in that state.

## Lesson

A parity check compares computed style of the first *visible* match. Before
pointing it at a kit screen, confirm the kit actually shows that part in the
state the check opens, including any prototype-only toggles.

Enforced by: tests/d5-nutrition.browser.mjs
