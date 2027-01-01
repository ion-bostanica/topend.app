# D4 — Nutrition, Settings, erase, privacy page

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Step 6 adds plans that an AI writes and the owner confirms.

## The screen
Only what changes on screens that exist.

## Content and data
- Nutrition: beside the day type "Hard day, from your plan" with a way to the week plan, or "Easy day, from Settings".
- Settings, the week of day types: "Days in a confirmed plan use the plan."
- Settings, Your data: what is sent to the AI provider. Meals: photo and text. Plans, only when you ask: goals, habits, weight, sleep and recovery, training, food totals, food targets, day types, fasting windows, plan rules, the confirmed plan. Never: medication, supplements, routines, dependency tracking, and goals or habits measured by them.
- Erase gets the part "Plans and rules". Its text: past food targets follow Settings again.
- Privacy page: the same three lists, in its own words, in place of the sentences that say none of this is sent.
- More: six of seven steps live.

## States
1. Nutrition with a day from the plan, and one from Settings.
2. Settings. The erase sheet for plans and rules. Erased, can be undone.
3. The privacy page. More.

## Interactions
- An erase asks twice, can be undone for seven days and offers the export first.

New pieces: none.

## Out of scope
The parts of these screens that stay as they are.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. It sits beside the screens of steps 2 to 5 in the kit. A new piece uses only existing tokens. Use the kit's own shell, tokens and components; they win over the description above.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back. A change of state while a plan is written is announced once, politely.
- Example data is invented. Plain words; no health advice, no praise and no blame. A session is never called done or missed.

## Deliverable
One kit page for the round, every state above reachable from its state switcher, at each width.
