# Postmortem: day ring draw cut short by a re-render

## Symptom

`web/tests/signin.spec.js` "with motion allowed, the day ring draws when the
screen opens" failed: after the page opened there was no `.s1-ring__day.is-draw`,
and in a real browser the ring's stroke vanished about 100 ms into its draw.

## Root cause

`start()` in `web/js/app.js` first renders the "signing" screen, then renders
again ("out", "unavailable" or the shell) once `GET /api/me` answers.
`renderSignIn` in `web/js/signin.js` replaced the whole screen and set the draw
class only on the very first render of the page, so the second render, a few
milliseconds later, dropped `is-draw` and threw away the running animation.

## Fix

`renderSignIn` remembers when the ring started drawing. A render that falls
inside the 1600 ms draw keeps `is-draw` and sets a negative `animation-delay`
equal to the time already elapsed, so the stroke carries on where it was instead
of restarting or disappearing. `resetSignIn` clears the start time. Reduced
motion still turns every animation off through the kit's media query.

## Lesson

Any one-shot entrance animation on a screen that is rebuilt with
`replaceChildren` must carry its progress across rebuilds, not hinge on
"first render".

Enforced by: web/tests/signin.spec.js
