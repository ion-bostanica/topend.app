# Postmortem: parity checks tripped on what their own adjustments left behind

## Symptom

`tests/d1-today.browser.mjs` failed in the state `empty` with "12 elements drawn, 14 built".
`tests/d5-more.browser.mjs` failed at every width because the drawn text read "your data The first
release" and the built text "your dataThe first release". Both screens looked right.

## Root cause

Both faults sat in the checks, not in the app.

- Today: the check takes the Log section, new in step 5, off the app's page before it compares with
  the drawing of step 3. With nothing planned, Log is the only thing in its list, so the two empty
  wrappers (`.td-grid`, `.td-list`) stayed and were counted.
- More: the drawing of step 5 has a line break in its markup between the two columns, the app has
  none. A grid does not draw it, but `textContent` turns it into a space.

## Fix

The Today check removes the list together with Log when it held nothing else. The More check removes
the blank text between the columns of the drawing before it reads the text.

## Lesson

A check that takes a part off a page has to take its empty wrappers too. Compare text without the
blanks that the layout does not draw.

Enforced by: tests/d1-today.browser.mjs, tests/d5-more.browser.mjs
