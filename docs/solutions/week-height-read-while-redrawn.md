# Postmortem: a layout test measured the week while the screen drew it anew

## Symptom

On 2027-01-01 the test "no sideways overflow at any width" of Nutrition was red
once, with "Cannot read properties of null (reading 'height')". The other 215
tests of the run were green, and so was the same test in the run before it.

## Root cause

`web/js/nutrition.js` draws the whole screen anew when the width passes
1200 px. The test starts wider than that and goes to 375 px, so a new draw is
due right after `setViewportSize`. `locator.boundingBox()` finds the element
first and measures it in a second step. The new draw came between the two, the
found element was no longer in the page, and its box was `null`.

## Fix

The test finds and measures the week in one `page.evaluate`, as its other
measurements already did. The app is not changed.

After a change of the width across 1200 px, read a size in one step.

Enforced by: web/tests/nutrition.spec.js
