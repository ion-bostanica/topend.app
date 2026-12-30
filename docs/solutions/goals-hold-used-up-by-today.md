# Postmortem: the Goals loading test lost its held answer to Today

## Symptom

`web/tests/goals.spec.js`, "drawn state loading", failed at 375 and 1440: no `[aria-busy="true"]`
in `#go-part`. The Goals page itself loads as before.

## Root cause

The fault sat in the test's fake service. It holds back the first answer it gives and no other. Its
route for one goal or habit, `/api/(goals|habits)/<id>`, also matches `/api/habits/today`. Since
Today shows habits, the app asks for that when it opens, before the Goals tab is pressed. Today used
up the hold, and Goals was answered at once.

## Fix

`/api/habits/today` has its own route in the fake, with a plain answer that never touches the hold.
The check for the loading state is unchanged.

## Lesson

A new request at app start reaches every fake whose pattern is wide enough. Give it its own route
there, above all where the fake counts answers or holds one back.

Enforced by: web/tests/goals.spec.js
