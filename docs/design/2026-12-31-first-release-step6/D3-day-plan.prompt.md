# D3 — Plan my day, on Today

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Step 6 adds plans that an AI writes and the owner confirms. In the morning the owner wants to know what today looks like.

## The screen
Today gets a block "Today's training" and the action Plan my day. The day plan opens as its own view under Today: the whole day in order of time, sessions and the saved medication, supplements and routines together.

## Content and data
- The block: today's sessions from the confirmed plan, with time, kind, minutes, effort and the goal or habit; or Rest day; or no plan. As training comes in: what was recorded.
- A day plan: the parts of the day as in Medication and care, each with its saved items ("Vitamin D, 1 tablet, with breakfast", "Evening skin care") and the sessions at their times. The saved items say "from your plans" and cannot be edited here.
- A session of today that starts before the time of asking stays in the plan and says "already planned".
- When it differs from the week: "Changed from your week: Run, easy, 40 min instead of Intervals, hard, 60 min", and why ("You slept 5:10 h and your recovery is below your usual range").
- Not confirmed yet; rules checked and guidance; built from; model, time, how often written; Confirm, Edit, Reject. Confirm says "Today's food target changes from Hard to Easy" when it does.

## States
1. Today with a session from the week, on a rest day, without any plan, without goal or habit, with training recorded, while a plan is being written, with a proposal that waits, no connection, could not load.
2. The day plan: a proposal that changes the week; a proposal that keeps it; without a week plan; a rest day; without saved medication or routines; confirmed; an edit that breaks a rule; no plan, with the rule named; the AI did not answer; remove the plan, asked once; changed on another device.
3. Medication and care could not load: the sessions show, and a line says the rest is missing.

## Interactions
- Plan my day names what is sent before it asks. Leaving does not stop the writing. While it is written, and when no plan came of it, both Today and the day view say so.
- Edit opens the same session form as in the week plan. A mark of a medication or routine is made on Today as before, not in the day plan.

New pieces: none beyond D1.

## Out of scope
The rest of Today. Meals in the day plan. As-needed medication.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. It sits beside the screens of steps 2 to 5 in the kit. A new piece uses only existing tokens. Use the kit's own shell, tokens and components; they win over the description above.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back. A change of state while a plan is written is announced once, politely.
- Example data is invented. Plain words; no health advice, no praise and no blame. A session is never called done or missed.

## Deliverable
One kit page for the round, every state above reachable from its state switcher, at each width.
