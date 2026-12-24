# Postmortem: focus lost on buttons without a key

## Symptom

With the focus on **Send typed meal**, a lost connection or a reconnect moved it to the heading of the
screen. **Next** in the onboarding had lost it the same way, and was first repaired in `shell.js` alone.

## Root cause

The shell redraws the screen on both events and finds the control again through `keyOf` in `web/js/log.js`.
`keyOf` knew an `id` or a `data-act`. The submit button of a form has neither, so its key was empty.
The redraw of Log a meal had its own, narrower rule and kept only controls with an `id`.

## Fix

`keyOf` names a submit button by its form. The special case in `shell.js` is gone, and Log a meal
uses `keyOf` for its own redraw too, as Nutrition and Settings do.

## Rule

A control that can hold the focus needs a key `keyOf` can give; extend `keyOf`, never one screen.

Enforced by: `web/tests/log.spec.js` and `web/tests/onboarding.spec.js` (the R89 tests).
