# D3 — A medication or supplement plan

## The screen
One form for a new plan and for a change.

## Content and data
- Medication or supplement; name; amount and unit; purpose (optional); note (optional).
- How often: every day, chosen weekdays, every N days, as needed.
- Parts of the day, one or more, each with an optional clock time.
- First day (may lie in the past), last day (optional), dose steps: from a day on, another amount.
- Every N days: the day it is counted from. A change that keeps N keeps the count.
- One sentence that reads the plan back.
- For a change: the day it starts, today by default. Earlier days keep the old dose and marks. Earlier versions in a fold. The form names every version the change replaces. A plan that has not started yet shows its first day instead.

## States
1. New, empty; chosen weekdays; a course with a dose step and a last day; as needed.
2. A change with its start day and the earlier versions.
3. Fields that need attention; saving; could not save, with everything typed still there.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, bands, folds, segments, fields, sheet, toast and notes. A new piece is named below and uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px, no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no advice about any medicine; nothing about reminders.

## Out of scope
Different amounts in one day's parts, on and off cycles, looking a medicine up.
