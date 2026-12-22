# D3 — Body status model (exploration)

An exploration the owner asked for while choosing the kit. It is not part of step 1: no step-1
unit builds it. It shows where the routine data of steps 2–5 could lead.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine. The owner wants to see
at a glance which parts of the routine are kept, mapped onto the body: "the liver can be healthy,
the skin can be not healthy, muscles can be healthy, stretching can be good or bad".

## 2. The screen
A realistic, anatomically correct body the owner can turn, each part lit by whether the routine
that part depends on was kept. The body matches the owner's sex (male or female model).
- Arrives: from More (phone) or the side rail (laptop).
- Leaves: back to More.

## 3. Content & data
The parts are the ones the owner can steer: skin care, sleep, sugar, late eating, and nutrient
gaps or excess. Owner's comment (2026-12-13): sugar affects the liver and the insulin organs; late
eating causes heartburn and worse sleep. Parts and the routine behind each (invented example
data, no real person):
- Skin: skin routine each evening, sunscreen, sleep.
- Brain and sleep: nights asleep 7 h or more; short nights linked to late dinners.
- Heart: easy cardio minutes, salt.
- Liver: added sugar, alcohol.
- Pancreas: added sugar, sweet snacks late in the evening.
- Stomach and food pipe: last meal 3 h before bed, heartburn marked, sleep lost on late nights.
- Gut: fibre.
- Kidneys: water, salt.
- Muscles: strength sessions, protein.
- Bones and joints: vitamin D and calcium once a target is set ("Not tracked yet").

Each part shows "On routine", "Off routine" or "Not tracked yet", and a "why" list of the records
behind it, each with where it came from (measured, typed, marked by you, from your meals).
Organs no routine steers yet show as a faint outline; vessels and nerves are hidden.

Wording: the status says whether the owner kept their own routine, never how healthy a part is.
The screen says once: "This shows whether you kept your own routine, not how healthy a part is. It
is not medical advice."

## 4. States
1. Today — mixed: some parts on routine, some off, one not tracked.
2. All on routine.
3. Nothing tracked yet — every part dim, each naming the step its routine arrives in.
4. A part chosen — the body highlights it, the camera moves in closer the smaller the organ, its "why" list is shown.
   The chosen part is drawn over the parts in front of it, big parts (muscles, skin) turn see-through,
   and every lit part has a glowing rim (owner's comment, 2026-12-13).
5. 3D not available — the list alone carries every part.

## 5. Interactions
- Drag turns the body; it turns slowly by itself unless the owner prefers reduced motion or a
  part is chosen.
- Tap a part on the body (taps reach through skin and muscle to the organ), or its row in the list, to choose it; tap again to clear.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.
On routine is drawn in the glow colours, off routine in the amber "over" colour, not tracked dim.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px. The figure is never the only way to
  read a status: the list carries every part and its status in text.
- Respect reduced-motion.
- The 3D library (three.js 0.160.0) and the anatomy models (open-anatomy-3d 0.1.0: male 7.6 MB,
  female 8.1 MB, CC BY 4.0, from BodyParts3D) load from jsDelivr, pinned, on this screen only;
  the credit line is shown under the body. If either fails, state 5.

## 8. Out of scope
Diagnosis, scores or health claims of any kind; real body data.

## 9. Deliverable
One kit page, every state above reachable, at each breakpoint.
