# Postmortem: the D2 shell check assumed the app opens on Home

## Symptom

In wave 3 of the step 2 meals plan, `node tests/d2-shell.browser.mjs` failed in all 36
cases (home, offline, unreachable, install, installios and account, at 375, 390 and 1440,
in dark and light). The app side had no greeting, day ring or "The first release" bands.
It showed "Meals could not load. Load again" instead.

## Root cause

U4 (R77) made the app open on Nutrition (`OPENS_ON = 'nutrition'` in `web/js/shell.js`).
The check was written in step 1, when the opening screen was Home. It still compared the
kit's Home main column, element by element, with whatever screen the app opened on. The
check also mocked only `/api/me` and `/api/nutrition/profile`. The Nutrition part's calls
to `/api/nutrition/days`, `/targets` and `/ai-error` therefore failed, and the app showed
its load error.

A second count difference was hidden behind the first. The kit's step 1 Home rail has one
part (Home). The app's rail has Home, Nutrition and More. The check picked every
`.s1-nav button`, so the element counts could never match. The non-current rail buttons
are already compared against the kit's "later" rail by `tests/d5-nutrition.browser.mjs`.

The failure showed up in the step 1 shell check, but the cause was in step 2's change to
the opening part. That change did not update the checks that depended on the old one.

## Fix

The fix is in the check. The app is not changed. `tests/d2-shell.browser.mjs` now:

- mocks `/api/nutrition/days`, `/api/nutrition/targets` and `/api/nutrition/ai-error`, as
  the D5 check does;
- opens the app's Home part (the visible `data-act="part" data-id="home"` button) and
  waits for the Home heading before it applies the state and compares;
- compares only the current rail button (`.s1-nav button[aria-current]`) and leaves the
  other rail buttons to the D5 check;
- compares the side rail container's (`.s1-side`) styles in full, but its text without
  the `.s1-nav` list and the Log `+` button (`.tab-log`). Its whole text otherwise
  carries the built parts list (kit "TopEndHome…", app "TopEndHomeNutritionMore+…"),
  which made all 12 cases at 1440 fail after the first fix.

## Lesson

A parity check that compares "the opening screen" depends on which part the app opens on.
If a change moves the opening part, rerun every `tests/*.browser.mjs` check that
navigates to `APP + '/'`. Each of those checks should navigate to the part it owns.

Enforced by: tests/d2-shell.browser.mjs
