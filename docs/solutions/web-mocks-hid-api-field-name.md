# Postmortem: web mocks hid the API's field name

## Symptom

Against the real service the day's energy level never showed on **Check the
proposal** or **Added to today**; every web test was green.

## Root cause

The web units were built in parallel from the plan's contract, which names the
day's energy `energyKcal`. The API answers `kcal` (`DayTarget`, and
docs/specs/topend.md FR-NUT-5). `web/js/log.js` read the plan's name, and the
mocks in `log.spec.js` and `nutrition.spec.js` used it too.

## Fix

The web reads `kcal` only, with no fallback to the other name, and the mocks
carry every field of the real `DayTarget`. `TargetsControllerTest` asserts
`kcal` on the API side.

The kit comparison scripts outside `web/` (`tests/d5-nutrition.browser.mjs`,
`tests/d6-log.browser.mjs`) mock the same call. They kept the old name after
the first fix and timed out waiting for the energy level. When an API field
name changes, search `tests/` as well as `web/tests/`.

Enforced by: web/tests/log.spec.js
