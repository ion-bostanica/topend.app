# Postmortem: two drawing checks failed on Settings, which an earlier wave had changed

## Symptom

In wave 7 of the training and day plans plan two side-by-side checks failed on parts that wave had
not changed:

- `tests/d4-today-goals.browser.mjs`: "7 elements drawn, 19 built" for Your data, and "36 elements
  drawn, 39 built" for the sheets that erase
- `tests/d1-laptop-layouts.browser.mjs`: `.se-target .te-seg: width drawing=260 app=194` at 1440 px

## Root cause

Wave 4 built Settings to the drawing of step 6: a new text in Your data, "Plans and rules" among the
parts to erase, and the source of a day type beside the macros. It updated `tests/d5-erase` and
`tests/d8-settings`, but not these two, which still compared the same parts with the drawings of step
5 and of 2026-12-23. They first ran again when wave 7 named them in its files.

The narrower choice is the same cause: the words "Easy day, from Settings" do not wrap, so their
column takes width from the choice beside it, within the limits of the grid.

## Fix

- The Today check compares Your data with the drawing of step 6 (state `settings-data`), and gives the
  sheets of step 5 the words and the one part more that step 6 adds.
- The laptop check hides the source of the day type, which its drawing does not have.
  `tests/d8-settings.browser.mjs` compares that text with the drawing of step 6.

## Lesson

A wave that changes a screen has to run every check that opens it, not only those its plan names:
search `tests/` for the selectors of the changed part.

Enforced by: tests/d4-today-goals.browser.mjs, tests/d1-laptop-layouts.browser.mjs
