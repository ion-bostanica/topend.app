# D4 — A care routine

## The screen
One form for a new routine and for a change: skin, teeth or other.

## Content and data
- Name; steps in order, each a short text; add, remove, move up.
- The same schedule, parts of the day, first and last day, note and sentence as a plan.
- For a change: the day it starts, and the earlier versions.

## States
1. New, with one empty step; a change with three steps.
2. Fields that need attention.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, bands, folds, segments, fields, sheet, toast and notes. A new piece is named below and uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px, no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no advice about any medicine; nothing about reminders.
