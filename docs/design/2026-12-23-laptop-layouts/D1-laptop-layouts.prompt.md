# D1 — Nutrition, Settings, Log a meal and Working and cost, laid out for a laptop and shorter on a phone

Redrawn on the owner's answers of 2026-12-23 about the live app.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine. Step 2, meals and targets, is live.

## 2. The screens
- Nutrition: the last 7 days, the chosen day's energy and its meals.
- Settings: body weight, goal phase and the coming targets first; everything set once is folded.
- Log a meal: the capture screen and "Check the proposal".
- Working and cost: the panel that opens from a proposal.

What the owner sent back: the right half of a laptop is empty (one 760 px column); on a laptop the week, the day's energy and the meals belong side by side; meals sit too far down; Settings is too long; the AI's error section is in the way on Nutrition; Working and cost is too wide on a laptop.

## 3. Content & data
Invented example data. Every figure adds up: the meals to the day, the macros to the energy, the targets to 72.0 kg.
- Week: 7 days, energy against each day's own top end.
- Meals: name, energy, macros, time, source, how far the AI was off, Change, Delete.
- Targets: one row for each of the next 7 days with its day type, energy and macros. The day type is chosen in that row; the separate list of weekdays is gone.
- Folded, each with its value in one line: fasting windows, factors, history.
- Working and cost: time against 5.0 s, tokens against 15,000, provider, model, tokens sent and in the answer, and how far the AI was off on average, photo and typed, over every meal logged in TopEnd.

## 4. States
1. Nutrition today; a day over its top end; a fast day; no meals yet; a meal not sent yet.
2. Log a meal: capture; Check the proposal.
3. Working and cost inside both top ends; over one.
4. Settings with everything folded; each fold open.

## 5. Interactions
- A day in the week chooses it.
- Working and cost opens the panel; Close, Escape or the scrim closes it. On a laptop it opens over the energy column, so the proposal stays readable beside it.
- A fold opens in place.
- A redraw keeps keyboard focus on the same control; the page behind the panel takes no focus while it is open.

## 6. Design system
The kit is the owner's prototype "TopEnd — app prototype" (https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp), through the app's own `web/css/kit.css`. New pieces: the week lying down, the side panel, the fold.

## 7. Constraints
- Widths 375, 1440 and 2046 (the owner's window). The side navigation starts at a 900 px wide app, the side-by-side columns at 1200 px.
- WCAG AA contrast, visible focus, targets at least 44 px, no status read by colour alone, reduced motion respected.

## 8. Out of scope
Home, More, onboarding and sign-in; new data from the API; the later steps' screens.

## 9. Deliverable
One page with every state above reachable, at each width, in both themes.
