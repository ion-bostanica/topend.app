# D3 — Nutrition's training line, More, and erasing sleep and training

## Product and user
The same single owner, on the screens that already exist.

## The screen
Three small changes: Nutrition names the training energy in the day's target, More shows step 4 as live, and the erase sheet gets the part Sleep and training.

## Content and data
- Nutrition: the training energy in the target and whether it is planned or recorded.
- More: four of seven steps live, step 5 next.
- Erase: what goes, that the sync stops, that past targets return to the planned energy, that Garmin keeps its own copy, and until when it can be undone. Everything also deletes the Garmin key at once; encrypted backups keep it, normally for seven days. The texts about marks and meals not sent yet and about copies at the AI providers stay as built.

## States
1. Nutrition with the planned and with the recorded energy.
2. More.
3. The erase sheet for the part and for everything; the second question; the undo question after days were fetched again.

## Interactions
- As built in step 3. After the erase the sync stays stopped until it is started again in Settings, also after an undo.

New pieces: none.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, meal rows, fields, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice.

## Out of scope
The rest of Nutrition, which stays as built.
