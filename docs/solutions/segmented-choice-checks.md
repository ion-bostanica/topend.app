# Postmortem: segmented choices broke the specs and the D8 parity check

## Symptom

- `web/tests/onboarding.spec.js` (R84) and `web/tests/settings.spec.js` (R80,
  goal phase, failed save) timed out in `locator.click` on the option text
  ("Lose fat", "Rest", "Get stronger"): `<input type="radio" …> intercepts
  pointer events`.
- `tests/d8-settings.browser.mjs` (R63) failed on `.te-seg span` colour and
  background, on `.te-seg` background at 1440, and on `.ob` `min-height`
  (`kit=auto app=0px`).
- `tests/d2-shell.browser.mjs` lost the bar, rail and menu in every state.

## Root cause

- `.te-seg` lays the radio over its label (`position: absolute; inset: 0;
  opacity: 0`), as the kit does. The span under it never gets the pointer, so
  Playwright's click on the text waits forever. The app was right, the test
  aimed at the wrong element.
- The D8 check read the first visible `.te-seg span`. That is the checked
  option in the kit (its goal starts on "Lose fat", its first Settings choice
  on "Claude") and an unchecked one in the app (goal starts on "Stay steady"),
  so it compared two different states. At 1440 the first visible `.te-seg`
  in the kit is its own Theme switch in the frame rail, not a Settings block.
- The kit's `.ob` is a grid item of `.screen` (`display: grid`), so its
  `min-height` is `auto`; the app put `.ob` in a block `.ob-wrap`.
- Wave 3 added a profile gate to the shell (`gate()` in `web/js/shell.js`):
  a 404 from `/api/nutrition/profile` opens onboarding. The D2 check stubbed
  only `/api/me`, so the static server's 404 sent it to onboarding.

## Fix

- The specs pick an option by its radio role (`getByRole('radio', {name})`).
- D8 compares unchecked options with `input:not(:checked) + span` and checked
  ones with `input:checked + span`, and reads Settings parts inside `.blk`.
- `.ob-wrap` is a grid (`align-content: start`, children `min-width: 0`),
  like the kit's screen.
- D2 stubs `/api/nutrition/profile` with 200 and waits for
  `.s1-app:not(.s1-app--ob)`, so a new gate fails it at once and clearly.

## Lesson

A new first-call gate in the shell needs a stub in every older browser check
that opens the app. A parity check must name the state of the part it reads.

Enforced by: tests/d8-settings.browser.mjs
