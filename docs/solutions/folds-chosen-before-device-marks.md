# Postmortem: folded parts chosen before the device's marks were read

## Symptom

`tests/d1-today.browser.mjs` failed in the state `unsent`: the drawing has
**Midday** folded, the app showed it open. The state `offline-none` failed too,
with the two unsent lines in the other order.

## Root cause

- App: on reopening **Today** the days read before are drawn at once, and that
  first draw chose the folded parts. The marks kept on the device were read
  only after it (`fill` in `web/js/today.js`), and the choice was not made
  again. A mark made in another window of the same device left its part open.
- Check: it kept the mark while its clock stood at 12:20 and then set the clock
  back to 12:19 for the meal. The app lists by the time a line was kept, so the
  meal came first.

## Fix

Opening the day chooses the folded parts again right after the device's lines
are read, before the service answers. A reconnect or a tap does not. The check
sets its clock to 12:18 for the mark and 12:19 for the meal.

## Lesson

A choice made once per opening has to wait for every local source it counts.

Enforced by: web/tests/today.spec.js
