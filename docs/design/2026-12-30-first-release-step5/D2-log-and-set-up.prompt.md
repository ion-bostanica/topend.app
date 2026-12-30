# D2 — Log and set up

## Product and user
TopEnd is a private, single-owner app for one person’s whole daily routine. Meals, targets, medication, care, sleep and training are live. Step 5 adds goals, habits and dependency tracking.

## The screen
Logging takes a few seconds and one hand. Making a goal or a habit takes one short form that says back, in one sentence, what TopEnd will check.

## Content and data
- Log weight: kilograms with one decimal and a day, today by default. One weigh-in counts per day.
- Log a number for a goal of the owner’s own; add a session with day and minutes to a training habit.
- New goal: what to measure (weight, food, sleep, recovery, training, plans, a number of its own), reach or keep a number, the number, the day, and where it starts.
- New habit: how it is checked, on single days or over the week, the number, how many days a week.
- Change, finish or stop, remove.

## States
1. Log weight: empty, a day that has a weigh-in already, an earlier day that changes past food targets, a field that needs attention, remove, the only weigh-in.
2. New goal: reach, keep, a number of its own, training, fields that need attention, saving, could not save. Change a goal. Finish or stop. Remove.
3. New habit: checked, by hand, over the week, a field that needs attention. Change a habit from a Monday the owner picks.
4. Log a number, add a session, all weigh-ins.

## Interactions
- A choice changes only the fields that depend on it, and keeps what is typed.
- An error stands under its field and says what to enter; the focus goes to the first one.
- While saving, the button stays in place and says so. After a failure the entries stay.
- Remove says what stays saved and where it can be erased. Finish or stop keeps everything.

New pieces: the sentence that says the habit back.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice, no praise and no blame.

## Out of scope
Suggested targets, units other than kilograms, a real training entry with calories, reminders.
