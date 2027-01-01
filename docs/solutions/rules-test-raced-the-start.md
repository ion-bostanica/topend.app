# Postmortem: a plan rules test drew the screen before the app had started

## Symptom

On 2027-01-01 the test "signing out and an erase leave nothing of the rules in
memory" was red in both runs, with "Cannot read properties of null (reading
'click')". The other 107 tests of the plan rules were green.

## Root cause

The test imports `web/js/rules.js` in the page and draws the rules itself,
right after `page.goto('/')`, which returns at the load event. The app is still
starting then. Once it knows who is signed in, `renderShell()` in
`web/js/shell.js` calls `dropAll()`, which resets every screen, the plan rules
too. That reset came while the test's own read was under way. The module
rightly dropped the answer, so no rule was drawn and there was no button to tap.

## Fix

The test waits for the tab "Body", which is drawn after that reset, before it
uses the module. The app is not changed.

A test that calls a screen's module itself shares its state with the running
app. Wait for the first screen before the first call. The same start was behind
[offline-test-raced-the-start.md](offline-test-raced-the-start.md).

Enforced by: web/tests/rules.spec.js
