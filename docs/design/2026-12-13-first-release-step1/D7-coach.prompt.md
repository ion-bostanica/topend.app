# D7 — Coach by sport (later step)

Redrawn on the owner's comment of 2026-12-13 on the prototype. Not part of step 1: no step-1 unit
builds it. It fixes the look the later steps build against.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine.

## 2. The screen
The coach reads the last 4 weeks of training, each body part's status, nutrition, sleep and stress, and shows KPIs per sport the owner set a goal for, with the next actions it built from them. Cards are built by the coach and change with the data.
- Arrives: the Coach tab.
- Leaves: Body, a sport's log, the plan.

## 3. Content & data
Invented example data.
- Scores: sleep, recovery, nutrition, stress.
- Sports: running, strength, martial arts, mobility; each its goal, status (on track, behind) and KPIs with 4 weeks.
- Next: action cards marked "Built by the coach", each with a reason and a control (repeats stepper, time slots, dinner time) and "Put it in my plan" / "Not today".
- Body, this week: each part's routine status.
- Ask: the chat with suggested questions.

## 4. States
1. Before sync.
2. Synced: scores and cards rebuilt, the changed card marked.
3. A card skipped, and undone.
4. A card put in the plan.

## 5. Interactions
- Sync now rebuilds the cards from the latest data.
- Controls change the card's numbers at once.
- Put it in my plan adds or changes the plan step.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px; no status read by colour alone.
- Respect reduced-motion.

## 8. Out of scope
Medical advice; real data; the agent protocol's name in the interface.

## 9. Deliverable
The Coach page of the kit, every state above reachable, at each breakpoint.
