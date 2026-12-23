# D2 — Plans and care

## The screen
Under More. Everything the owner takes and does, in one list, and where a plan is added, changed, stopped or removed.

## Content and data
- Groups: Medication, Supplements, Care routines, Ended (folded).
- A row: name, dose now, schedule in words ("Every day, morning at 07:30"), first day, next dose step or last day, purpose, note. A routine shows its steps.

## States
1. The list; Ended opened; no plans yet; loading; could not load; no connection.
2. Stop a plan: the last day, today by default. In the same sheet, "Added by mistake? Remove it".
3. Remove: what goes and what stays, asked once.
4. Saved: the kit's message, in the kit's place for it (top on a phone, bottom from 900 px).

## Interactions
- Stop moves the plan to Ended after its last day; its marks stay.
- Remove takes the plan and its marks off every screen; both stay in the saved history until the owner erases them.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, bands, folds, segments, fields, sheet, toast and notes. A new piece is named below and uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px, no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no advice about any medicine; nothing about reminders.

## Out of scope
Stock, refills, interactions, warnings.
