# Postmortem: erased meals still shown by Nutrition

## Symptom

After **Erase meals** in Settings, opening Nutrition painted the erased meals until the
reload answered, and kept them on screen when the reload failed.

## Root cause

`web/js/nutrition.js` keeps its loaded week in module memory across screens. The erase in
`web/js/settings.js` dropped only its own state, so nothing told Nutrition that its week was
gone. A failed reload keeps a loaded week on purpose, which made the stale week permanent. A
read already under way during the erase could also bring the old meals back afterwards.

## Fix

The shell gives Settings an `erased` callback, `nutrition.forget`. It drops the week, redraws
Nutrition when it is on screen, and `fetchWeek` reads again when its week was dropped
meanwhile. It also runs after an erase that did not finish, since some records may be gone.

## Lesson

A part that keeps server records in memory needs a way to forget them, and an erase calls it.

Enforced by: web/tests/privacy.spec.js
