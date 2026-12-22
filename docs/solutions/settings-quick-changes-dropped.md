# Postmortem: quick settings changes dropped

## Symptom

In **Settings**, the owner set Monday to Rest and straight after Tuesday to
Hard. Only Monday was sent, Tuesday jumped back to Easy, and the screen said
"Saved. Your targets are updated." Goal phase, factors, fasting windows and the
weight were dropped the same way.

## Root cause

`save()` and `saveWeight()` in `web/js/settings.js` shared one `busy` flag and
returned silently while it was set. The flag stayed set through the PUT and the
re-reads of targets and history. The browser had already moved the control, so
the redraw after the first save put it back and hid the loss.

## Fix

Every save goes into one queue. Each change is a function of the settings, run
when its turn comes, so it builds on the answer to the change before it (the
API takes the whole week, not one day). The screen is redrawn and the message
said once the queue is empty. A second tap on the same button before the redraw
is still one save. **Remove** names its window by value, not by row number. A
load that overlaps a save does not overwrite the newer settings.

## Lesson

A `busy` guard that returns early on a control the browser has already changed
loses input. Queue the change, or disable the control while it cannot be used.

Enforced by: web/tests/settings.spec.js
