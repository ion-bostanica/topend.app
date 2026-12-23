# D1 — Today

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Steps 1 and 2 (sign-in, meals and targets) are live. Today replaces Home as the first tab and is what the app opens on.

## The screen
What is due comes first, then the ring that shows how much of the day is marked. The owner opens it several times a day, mostly on a phone, often with one hand, to mark what was taken or done.

## Content and data
- Items due today from the plans and routines, grouped by part of the day: Morning, Midday, Evening, Bedtime. Each item: name, dose (or number of steps), an optional clock time, a note such as "With breakfast".
- A mark: done or skipped, the day it applies to and the time it was made, with the date when that was another day. An unmarked item reads "not marked" and never as skipped.
- A routine is marked as a whole with one tap; opened, each step can be marked, and it then reads "2 of 3 done".
- As needed: never due. Each use has a time, an amount and its unit, several a day; it stays on its day when the plan changes.
- Yesterday's unmarked items under their own heading "Yesterday", not as due.
- The last 7 days with the share marked, and a date field for an older day, back to the first plan's start.
- Not sent yet: marks and meals kept on this device, each with Send and Discard, also when nothing is planned.

## States
1. A day in progress, with a finished part folded; early morning with nothing marked; everything marked.
2. A routine opened with one step missing.
3. Yesterday's list; an earlier day; an older day picked by date.
4. Log an as-needed use; change or remove one.
5. No connection; marks not sent yet; a mark that was not accepted; the app opened offline the next day, and later, when the list has expired.
6. Nothing due today; no plans yet; loading; the day could not load.

## Interactions
- The round check marks done; Skip marks skipped; Undo clears either. The change shows at once.
- A part whose items are all marked is folded the next time the screen opens, never under the finger.
- Without a connection a mark is kept on the device and listed under Not sent yet. The last list read stays on the device, so marking also works when the app is opened offline. It stands under its own day, and a mark there counts for that day. Opened after the end of the next day, the app deletes that list and says so; unsent marks stay.
- An item already marked keeps the name, dose and part of the day it was marked with, whatever the plan became later.
- Days ahead cannot be marked.

New pieces: the round check, the item row, the ring in four parts with the count on its horizon.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, bands, folds, segments, fields, sheet, toast and notes. A new piece is named below and uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px, no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no advice about any medicine; nothing about reminders.

## Out of scope
Meals on Today, adherence over time, reminders, the later steps' blocks.
