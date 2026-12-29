# Postmortem: a sign-in test went offline before the app had started

## Symptom

On 2026-12-29 the web job of a change to the Garmin sync only was red. The test
"sign-in unavailable: offline when "Continue with Google" is tapped" waited 30
seconds for the button, on the first run and on the retry.

## Root cause

The test went offline right after `page.goto('/')`, which returns at the load
event. The app is not ready then: `start()` in `web/js/app.js` first checks the
list kept on the device, for up to a second, and only then looks whether there
is a connection. When the test was faster, the app started offline and rightly
showed "Sign-in is unavailable right now", which has no Google button.

## Fix

The test waits for the signed-out screen before it goes offline. The app is not
changed.

A page that has loaded is not an app that has started. Wait for the screen the
test begins on before changing the connection.

Enforced by: web/tests/signin.spec.js
