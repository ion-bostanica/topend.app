# D4 — Today over the body (later step)

Redrawn on the owner's comment of 2026-12-13 on the prototype. Not part of step 1: no step-1 unit
builds it. It fixes the look the later steps build against.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine.

## 2. The screen
The opening screen of the app once the routine data of later steps exists. The 3D body (D3) is the dashboard: the day's signals float round it on glass chips, each joined by a thin line to the part it reads, and the line follows the body as it turns.
- Arrives: the Today tab.
- Leaves: a signal's detail, Body, Nutrition, a routine's screen.

## 3. Content & data
Invented example data, no real person.
- Signals: HRV (heart), VO₂ max (heart), training status (muscles), energy (brain), load mix (muscles, as bars by intensity), body age (no part). Each has 4 weeks of values, how it is worked out, why it moved and where it came from; where two sources disagree it names both and the figure shown.
- Plan: today's steps in time order (routines, meals, supplements, training), each with a check; a "Now" marker.
- Routines this week as rings (done of planned).
- Food today: energy and protein headroom.
- Trends, 4 weeks: resting heart rate, sleep, stress, weight, steps, protein.

## 4. States
1. Today, nothing chosen.
2. A signal chosen: its chip and line light, its part lights on the body, its detail shows.
3. A part tapped on the body: its status and records show.
4. 3D not available: the chips stand alone in a grid.

## 5. Interactions
- Tap a signal to choose it, again to clear.
- Drag turns the body; tap a part to light it.
- Tap a plan step's check to mark it done.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px; no status read by colour alone.
- Respect reduced-motion.

## 8. Out of scope
Diagnosis, health scores or medical claims; real body data.

## 9. Deliverable
The Today page of the kit, every state above reachable, at each breakpoint.
