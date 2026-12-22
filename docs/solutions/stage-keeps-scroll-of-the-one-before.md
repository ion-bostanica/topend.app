# Postmortem: a new stage kept the scroll position of the one before

## Symptom

At 375x800, **Add to today** from a scrolled proposal opened **Added to today** with its
heading above the visible area (top -28, bottom 0, while the top bar ends at 67). The title
and the kcal line were hidden. Focus was on the heading, so the focus tests passed.

## Root cause

The scroller is the shell's `.s1-main`, not the page. Log a meal redraws its stages inside
that element, so its `scrollTop` survives the redraw. Every heading is focused with
`preventScroll: true`, so the focus move does not correct it. A menu change was never
affected: the shell builds a new `.s1-main` each time.

**Change the meal** (inside Nutrition's `.s1-main`) and the onboarding steps (inside
`.s1-app--ob`) redraw in place in the same way and had the same fault.

## Fix

The code that changes the stage resets its scroller after drawing: `go()` in `web/js/log.js`,
`startEdit()` in `web/js/nutrition.js`, and `render()` with focus in `web/js/onboarding.js`.
**Type it instead** changed the stage without `go()`; it now uses it. A redraw of the same
stage keeps its position.

## Lesson

`toBeFocused` and `toBeVisible` do not prove that a heading is on screen. A screen that
redraws in place needs a test that scrolls first, then checks the scroller and the heading's box.

Enforced by: web/tests/log.spec.js
