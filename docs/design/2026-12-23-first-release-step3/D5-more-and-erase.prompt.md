# D5 — More, and erasing medication and care

## The screens
- More: Plans and care, Settings, and the first release step by step (moved here from Home). It fills a wide window.
- Settings, Your data: the export and erase words name medication and care, and the erase sheet gets the part "Medication and care". Erasing it removes unsent marks and the list kept for offline use too, and the sheet says so; an unsent meal stays. Erasing targets says that TopEnd asks for the body data again. The text says medication and care are not sent to the AI providers.

## States
1. More.
2. Erase, with Medication and care chosen; the second question, which names the day until which it can be undone; the finished message.
3. Settings with erased parts waiting: each with its deletion day, Undo and Delete now; the Delete now question; the question before an undo when something was added since; undone; an erase, undo or deletion that is not finished yet; the backup copy outside the server is late.
4. The message with Undo above the setup, after targets or everything were erased.

## Design system
The kit "TopEnd — UI kit" (https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot) through `web/css/kit.css`: its tokens, bands, folds, segments, fields, sheet, toast and notes. A new piece is named below and uses only existing tokens.

## Constraints
- Widths 375, 1440 and 2550. Side navigation from a 900 px wide app, columns from 1200 px, and the page fills a wide window.
- WCAG 2.2 AA in the dark and the light palette, visible focus, targets of at least 44 px, no status read by colour alone, reduced motion respected.
- A redraw keeps keyboard focus on the same control. A sheet keeps the focus inside, closes with Close, Escape or the scrim, and gives the focus back.
- Example data is invented. Plain words; no advice about any medicine; nothing about reminders.
