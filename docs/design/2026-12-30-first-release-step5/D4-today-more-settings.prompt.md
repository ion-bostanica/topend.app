# D4 — Today, More, Settings

## Product and user
TopEnd is a private, single-owner app for one person’s whole daily routine. Meals, targets, medication, care, sleep and training are live. Step 5 adds goals, habits and dependency tracking.

## The screen
Only what changes on screens that exist. The menu has five parts: Today, Nutrition, Body (until now “Sleep & training”), Goals and More, with the + for a meal between Nutrition and Body.

## Content and data
- Today: the habits of this week, a tick for those done by hand, Log weight and, once something is tracked, Private entry. It never shows the name, unit or amount of what is tracked.
- Entries not sent: a weight and a tick by name, a use as “Private entry”.
- More: Dependency tracking between Plans and care and Settings, without a name or a number. Five of seven steps live.
- Settings: the weight the food targets use with its day and a way to Goals, in place of the weight fields. Erase has two parts more: Goals and habits, and Dependency tracking. Weigh-ins go with Targets. The text says that none of these records are sent to the AI providers, and that the export shows them in readable form.
- Nutrition: the weight a day’s targets rest on, with its date.

## States
1. Today: with habits, without habits or tracks, a private entry, a private entry with two tracks, no connection, habits could not load.
2. More. Settings, the erase sheet for goals and habits, for dependency tracking, for targets with the weigh-ins, erased and can be undone.

## Interactions
- A tick answers at once and can be cleared. Open leads to the habit.
- With two tracks the private entry asks First or Second and still names neither.
- An erase asks twice, can be undone for seven days and offers the export first.

New pieces: none.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice, no praise and no blame.

## Out of scope
The parts of Today, Settings and Nutrition that stay as they are; the plan of the day (step 6).
