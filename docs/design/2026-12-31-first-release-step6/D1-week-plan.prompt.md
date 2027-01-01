# D1 — The week plan in Body

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Meals, targets, medication, care, sleep, training, goals, habits and dependency tracking are live. Step 6 adds plans that an AI writes and the owner confirms.

## The screen
A new block "Week plan" on Body, above the recorded training. It leads to the plan rules (D2), to a session's form and to the proposal. The owner comes here to ask for a week, to read it and to compare it with what the watch recorded.

## Content and data
- One day row per day, Monday to Sunday: weekday and date, day type (Hard, Easy, Rest), and up to three sessions with start time, kind, minutes, effort, the goal or habit it serves and a reason of at most 160 characters. Longest: "Tuesday 5 January · 18:30 Strength, upper body · 60 min · Hard · for Bench press 80 kg".
- Ask: This week from today, or Next week, with the dates. A line on what is sent to the AI ("your goals, habits, weight, sleep, training, food totals, food targets, day types, fasting windows, rules and confirmed plan") and what is not ("medication, care and dependency tracking, and goals or habits measured by them, are never sent"), with the name of the provider.
- A proposal: Not confirmed yet; the days; "Checked by the app" with each hard rule; "Guidance only, not checked"; "Built from" with kinds of records, days, number, and the goals and habits by name; the model, how long it took, how often it was written; Confirm, Edit, Reject.
- A confirmed week starts with today; the days before it stand folded below as "Earlier this week". Today is marked, the changed and overridden rules named with date and time. Days before today show what was recorded beside the sessions ("Recorded: Run, 42 min, 7.1 km, 18:12" "Nothing recorded" when the day is complete, or "Nothing from your watch yet").
- Below, as today: the recorded training.

## States
1. No plan yet. No goal and no habit: it says a plan needs one and offers both. Only goals and habits measured by medication or care: it says those are never sent and so cannot carry a plan. No rules yet: the app checks none.
2. Asking. Being written. Being written again: the same words. Still being written after coming back.
3. A proposal. A proposal beside a confirmed week it would replace ("Replaces Thursday to Sunday; Monday to Wednesday stay").
4. No plan: the rule that kept failing, named; the plan was not complete; the AI did not answer; too slow; the service restarted. Each with Try again.
5. Confirmed: middle of the week, with next week's plan too, with a rule overridden, a goal that is no longer there.
6. Edit: a session's form; an edit that breaks a rule, named, with Confirm anyway.
7. Remove the plan from today on, asked once. Changed on another device. Loading, could not load, no connection.

## Interactions
- Ask writes nothing until the owner confirms. Leaving the screen does not stop the writing.
- Edit changes a session's kind, start, minutes, effort, and goal or habit, adds one or removes one. Each change checks the rules at once.
- Confirm says that the food targets of these days follow the plan. Reject keeps the confirmed plan as it is.

New pieces: a day row of a plan; the "being written" note.

## Out of scope
The recorded training, nights and sync, which stay as they are. Chat, a note to the AI, reminders.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. It sits beside the screens of steps 2 to 5 in the kit. A new piece uses only existing tokens. Use the kit's own shell, tokens and components; they win over the description above.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back. A change of state while a plan is written is announced once, politely.
- Example data is invented. Plain words; no health advice, no praise and no blame. A session is never called done or missed.

## Deliverable
One kit page for the round, every state above reachable from its state switcher, at each width.
