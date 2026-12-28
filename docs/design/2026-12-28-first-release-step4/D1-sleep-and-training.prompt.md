# D1 — Sleep and training

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Meals, targets, medication and care are live. This screen is a tab of its own, between Nutrition and More.

## The screen
How the owner slept, how recovered they are and what they trained, for one day, read from their Garmin watch. Mostly opened on a phone in the morning.

## Content and data
- The day with its day type, the last sync that worked and Sync now.
- The night that ended on the day: time asleep, when the night began and ended, minutes of deep, light and REM sleep, minutes awake and minutes the watch could not measure. A nap stands apart from the night.
- Recovery: Garmin's sleep score, Body Battery on waking and at bedtime, heart rate variability with Garmin's status and usual range, resting heart rate.
- Activities by kind, never by Garmin's name for them, because those carry places: energy without the resting part, start time, length, distance, load, average and highest pulse, training effect.
- The training energy in the day's calorie target, whether it is planned or recorded, and why.
- The last seven nights against a line at 8 hours, and a date field for an older day, back to the first day fetched.

## States
1. Today with a short walk; with a workout that beats the plan; no night yet; a night with values missing.
2. An earlier day with a nap; a night the watch did not record; a day not complete; an older day picked by date.
3. Garmin not connected; the first sync runs; syncing; synced.
4. Garmin not reached; only part arrived; Garmin asks to wait; the key not accepted; the key ends soon.
5. The key removed; erased; everything erased, the key too; the erase undone with the sync still stopped; loading; the day could not load; no connection.

## Interactions
- A bar opens its day. Show opens the picked day. Back to today returns.
- Sync now fetches today, yesterday and every day not complete. Fetch this day again replaces one earlier day.
- A control that is busy stays in place with new words and keeps the focus. While a note offers Try again, or Garmin asks to wait, Sync now is not offered beside it.
- What is saved stays on screen through every failure, and each failure says what it means and what happens next.

New pieces: none. The night uses the level, the measures use the bands, the activities use the meal rows.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, meal rows, fields, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice.

## Out of scope
Training Readiness, a minute-by-minute night, routes and places, trends over time, entering a night or a workout by hand, reminders.
