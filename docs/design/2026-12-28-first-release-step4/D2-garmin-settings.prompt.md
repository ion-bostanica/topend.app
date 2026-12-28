# D2 — Garmin in Settings

## Product and user
The same single owner. They connect Garmin once and return about once a year, when the key ends.

## The screen
A Garmin block in Settings, before Your data. It explains how to make the key in Garmin Connect, takes the key, and shows afterwards how the sync is doing.

## Content and data
- Not connected: two steps with a link to Garmin's key page, the key as a hidden field, the key's last day, the first day to fetch (one year back suggested).
- Connected: how the sync is doing, the last sync that worked, the first day, the key's last day. The key itself is never shown again.

## States
1. Connect; fields that need attention; checking the key; Garmin refuses it; Garmin not reached.
2. Connected; the first sync runs; the sync fails; only part arrived; Garmin asks to wait; the key ends soon; the key not accepted; stopped after an erase.
3. Sheets: a new key, an earlier first day, remove the key.

## Interactions
- Connect checks the key with Garmin and saves only a key Garmin accepts. A refused form keeps its fields.
- Enter a new key replaces the old one and the sync goes on, except after an erase: then it stays stopped. The sheet says to enter the new key straight away, because Garmin may end the old one.
- Remove the key stops the sync and leaves what is saved. After an erase, Start again asks for the first day.

New pieces: the two numbered steps.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, level, week, bands, meal rows, fields, sheet, toast and notes. A new piece uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px (a link inside a sentence excepted), no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no health advice.

## Out of scope
The rest of Settings; signing in to Garmin with a password.
