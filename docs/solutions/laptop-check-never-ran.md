# Postmortem: the laptop layout check never ran, so its differences stayed hidden

## Symptom

In wave 4 of the sleep and training screen plan `node tests/d1-laptop-layouts.browser.mjs`
failed on parts that wave had not changed:

- `.top .te-small: column-gap drawing=8px app=normal` on Log a meal and Check the proposal
- `.te-topend: min-height drawing=auto app=0px` on Nutrition at 1440 px

## Root cause

The check's default port was 4190. Node's `fetch` refuses that port ("bad port"), so
the wait for the web server failed before anything was compared. Wave 4 moved the check to
port 4207, and it compared the screens for the first time with its default port. Both
differences are as old as the check:

- The drawing gives the line under the title the class `nu-sub`; `head` in `web/js/log.js`
  did not.
- The drawing's "Top end" stands in a grid, the app's in a plain block. For the same unset
  `min-height` the browser answers `auto` in the one and `0px` in the other.

## Fix

- `head` in `web/js/log.js` uses `nu-sub`, as the drawing does. It looks the same: the line
  holds one text.
- The check reads `min-height: auto` as `0px`. A least height that is really set still differs.

## Lesson

A new check counts only after it has run to its end once, as it is started by default. Pick a
port that `fetch` accepts: 4190 is on its list of blocked ports.

Enforced by: tests/d1-laptop-layouts.browser.mjs
