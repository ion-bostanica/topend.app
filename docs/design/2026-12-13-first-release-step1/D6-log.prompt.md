# D6 — Log anything from one + (later step)

Redrawn on the owner's comment of 2026-12-13 on the prototype. Not part of step 1: no step-1 unit
builds it. It fixes the look the later steps build against.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine.

## 2. The screen
One large + in the middle of the tab bar logs anything, from a sheet of tiles.
- Arrives: the + from any screen.
- Leaves: back where the owner was, with a confirmation; a meal photo or typed food goes to the meal flow.

## 3. Content & data
Tiles: meal photo, food, water, supplement, medication, routine, training, symptom, weight. Water adds 250, 500 or 750 ml; supplement and medication pick from the owner's own list; routine lists today's open steps; symptom picks from a short list; weight is a number. Every entry lands in today's plan as logged.

## 4. States
1. The sheet of tiles.
2. Each tile's own sheet.
3. Logged: the confirmation.

## 5. Interactions
- Tap + to open; a tile opens its sheet; one tap logs and closes.
- Close or Escape returns without logging.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px; no status read by colour alone.
- Respect reduced-motion.

## 8. Out of scope
Dosage advice of any kind; real data.

## 9. Deliverable
The Log page of the kit, every state above reachable, at each breakpoint.
