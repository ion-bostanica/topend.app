# D1 — Goals

## Product and user
TopEnd is a private, single-owner app for one person’s whole daily routine. Meals, targets, medication, care, sleep and training are live. Step 5 adds goals, habits and dependency tracking. This is a new tab, between Body and More.

## The screen
Is the owner on the way to what they set out to reach, and did they keep this week’s habits? The answer stands in one word and one line, with the values it rests on one step deeper.

## Content and data
- Weight: the last weigh-in with its day, the average of the last 14 days, Log weight, all weigh-ins.
- Goals, in the owner’s order: name, the value now, the number and day to reach, and one word: ahead, on track, at risk, off track, stalled, not enough data yet, reached, not reached, no new data. A mark shows where the straight line stands today.
- One goal: the sentence behind the word, the line with its margin and the saved values, the average, what was counted and which days were left out, an earlier version after a change.
- Habits: this week against its number, days left, the last four weeks as kept, missed or not enough data, and the weeks kept in a row.
- One habit: five weeks by day, the sessions for a training habit, where the days come from.
- Ended goals and habits, folded away.

## States
1. Goals: filled, empty, with ended ones, loading, could not load, no connection, an entry not sent, an entry refused, erased.
2. One goal: every word above, a goal that keeps a number, a number the owner types, an entry too old, a source that stopped, a goal changed on the way.
3. One habit: from meals, ticked by hand, training over the week, the watch has the same session, a week without enough data, a source that stopped, a change from next Monday.

## Interactions
- A band opens its goal or habit. Change the order opens a sheet with Up and Down.
- In a habit ticked by hand a day is a button: press to tick, press again to clear. In every other habit a day is only read.
- When the watch recorded the session the owner added by hand, the owner picks: remove the one added, or keep both.
- A source that stopped is named with a way to Settings; no week is called missed for it.

New pieces: the line chart with its margin, the week of seven days, the four small week marks, the mark on a band.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice, no praise and no blame.

## Out of scope
A predicted end date, limits typed per goal, advice, sharing, reminders, charts over a year (step 7).
