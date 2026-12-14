# D8 — Connections and Settings, shorter (later step)

Redrawn on the owner's comment of 2026-12-13 on the prototype. Not part of step 1: no step-1 unit
builds it. It fixes the look the later steps build against.

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine.

## 2. The screen
The same choices as before with far less copy.
- Arrives: More.
- Leaves: a connection's consent sheet; Privacy.

## 3. Content & data
- Connections: tiles for what brings data in (Strava, Garmin Connect, Oura, Apple Health, Withings, Whoop) and what shares out (Sport Hub), each on with its last sync, or off.
- Settings: AI provider and the photo top end and time; units and theme; links to Privacy and Connections; replay onboarding and restore example data.

## 4. States
1. Some connections on, some off.
2. A connection's consent sheet.

## 5. Interactions
- Tap a tile to open its consent sheet.
- Settings change at once.

## 6. Design system
The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, targets at least 44 px; no status read by colour alone.
- Respect reduced-motion.

## 8. Out of scope
New settings.

## 9. Deliverable
The Connections and Settings page of the kit, every state above reachable, at each breakpoint.
