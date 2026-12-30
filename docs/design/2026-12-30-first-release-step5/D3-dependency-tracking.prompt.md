# D3 — Dependency tracking

## Product and user
TopEnd is a private, single-owner app for one person’s whole daily routine. Meals, targets, medication, care, sleep and training are live. Step 5 adds goals, habits and dependency tracking. This screen is private: it sits under More, and the names on it show nowhere else.

## The screen
How long since the last use, or how much this week against a maximum the owner set. It measures and nothing more. A line that points to professional support is always in view above it.

## Content and data
- The support text, word for word: “TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous.”
- Stop: the time since the last use or the start, the next milestone (1 day, 1 week, 30, 90, 365 days, and the owner’s own), earlier runs, the longest run, days without a use in the last 90.
- Cut down: this week or day against the owner’s maximum, the eight before, the average of the last four against the four before.
- A use: day, time and, where there is a unit, how much.

## States
1. Stopped for 22 days, the first day in hours, a new run after a use, a milestone reached, past every milestone.
2. Cut down: under, over the maximum, nothing this week. Two tracks, each with the word that names it on Today (First, Second). Nothing tracked.
3. Log a use with and without an amount, a field that needs attention, all uses, change or remove a use.
4. New track to stop, new track to cut down, fields that need attention, change, end, start again, remove. An ended track is folded away at the end of the screen.
5. Loading, could not load, no connection with an entry kept, an entry refused, erased.

## Interactions
- Log a use on a stopped track says before saving that a new run starts and the earlier ones stay.
- TopEnd suggests no maximum and names no effect on health. No praise, no blame, no red alarm.

New pieces: the bars of earlier weeks with the maximum as a line.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice, no praise and no blame.

## Out of scope
Urges and triggers, treatment, crisis help, phone numbers of services, health effects, money saved, sharing, reminders.
