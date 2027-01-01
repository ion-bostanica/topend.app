# D2 — Plan rules

## Product and user
TopEnd is a private, single-owner app for one person's whole daily routine. Step 6 adds plans that an AI writes and the owner confirms. The owner sets the rules a plan has to keep.

## The screen
A list of rules, reached from the week plan in Body and from a plan that names a rule, and one form to add or change a rule. Back leads to Body.

## Content and data
- Two groups. "Checked by the app": No two hard days in a row; Rest days: at least 2 a week, and always Sunday; At most 5 sessions a week; No session between 21:00 and 07:00, on Monday to Friday. "Guidance for the AI, not checked": the owner's own words, at most 300 characters each, for example "Long runs on Saturday when the weather allows".
- One order over all of them; the first rule named when several fail.
- In the form of a time window over midnight: "A window over midnight belongs to the day it starts on."
- A line that a changed rule changes no saved plan.

## States
1. With rules. No rules yet. One group empty.
2. Change the order.
3. New rule: the choice of type, then its values. Each of the five forms. A value missing or not possible (0 sessions; 7 rest days a week; a window with the same start and end).
4. Change a rule. Remove a rule, asked once. Changed on another device. Loading, could not load, no connection.

## Interactions
- Add asks for the type first. Only one rule each of "no two hard days", "rest days" and "most sessions"; several time windows and texts.
- Order with Up and Down buttons, as for goals.

New pieces: none.

## Out of scope
The plans themselves.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, rows, fields, segments, sheet, toast and notes. It sits beside the screens of steps 2 to 5 in the kit. A new piece uses only existing tokens. Use the kit's own shell, tokens and components; they win over the description above.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back. A change of state while a plan is written is announced once, politely.
- Example data is invented. Plain words; no health advice, no praise and no blame. A session is never called done or missed.

## Deliverable
One kit page for the round, every state above reachable from its state switcher, at each width.
