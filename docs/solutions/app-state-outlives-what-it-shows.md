# Postmortem: screens kept or lost state the owner did not expect

## Symptom

A deleted meal stayed on screen while the app said "Deleted". A reconnect threw away an open
"Change the meal". An erased proposal stayed open. The + dropped a photo that could not be read.

## Root cause

The parts keep their state in module memory, and each cleared it on the wrong signal: Nutrition
took any redraw with focus for a new visit, handed back a read already under way after a write,
and Log a meal was not told about an erase and cleared a failed capture on the +.

## Fix

- The shell passes `opened` only when the owner goes to a part; a redraw keeps an open edit.
- `nutrition.wrote()` marks a write, and a week read before it is read again.
- The shell's `erased(part)` tells Nutrition and Log a meal.
- A failed capture is kept on the device at once, under **Not sent yet**.

## Lesson

A redraw is not a visit, and an answer is only as new as the moment it was asked for.

Enforced by: web/tests/nutrition.spec.js, web/tests/log.spec.js, web/tests/privacy.spec.js
