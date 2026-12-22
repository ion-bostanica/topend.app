# D5 — Nutrition in depth (later step)

Redrawn on the owner's comment of 2026-12-13 on the prototype. Not part of step 1: no step-1 unit
builds it. It fixes the look the later steps build against.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine.

## 2. The screen
Nutrition for a day and the week, deeper than macros: micronutrients, an inflammation index from food, and the organs food feeds, shown on the 3D body.
- Arrives: the Nutrition tab.
- Leaves: a meal, Body, Log.

## 3. Content & data
Invented example data.
- The week's energy as bars against the top end; macros.
- Micronutrients: 13 rows (fibre, vitamins D, B12, C, folate, iron, magnesium, zinc, calcium, potassium, omega-3; sodium and added sugar as upper limits), each today's amount of its target and 7 days as cells; a row opens to its sources.
- Inflammation from food: today's index (below zero calms, above inflames), 4 weeks, what raised and what calmed it. Says once: an index of what you ate, scored like the Dietary Inflammatory Index, not a blood test.
- What your food feeds: gut, stomach and food pipe, liver, pancreas, kidneys; the chosen one zoomed on the body with its records.
- Meals.

## 4. States
1. Today, gut chosen.
2. A micronutrient row open.
3. Another organ chosen.
4. 3D not available: the organ list carries every status.

## 5. Interactions
- Tap a day bar to choose the day.
- Tap a micronutrient row to open or close it.
- Tap an organ chip, or the organ on the body, to choose it.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px; no status read by colour alone.
- Respect reduced-motion.

## 8. Out of scope
Diagnosis, lab values, medical claims; real data.

## 9. Deliverable
The Nutrition page of the kit, every state above reachable, at each breakpoint.
