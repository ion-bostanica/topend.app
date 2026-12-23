# Designs — first release, step 1 (foundation)
Ask: Plan step 1 (foundation) of the first release: sign-in, the installable app's shell and its opening screen (docs/plans/2026-12-13-001-feat-first-release-plan.md, R1–R5, R20, R21, R77, R78).
Design base: the owner's prototype "TopEnd — app prototype", https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp (chosen as the kit on 2026-12-13)
Plan: docs/plans/2026-12-13-002-feat-first-release-step1-foundation-plan.md (D1, D2); step 2 (D2, D5, D6, D8), live since 2026-12-23, as built in docs/specs/topend.md; D3, D4, D7 are for later steps

| D-ID | screen / flow | prompt | kit page | approved | artefacts |
|---|---|---|---|---|---|
| D1 | Sign-in flow | D1-sign-in.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D1-sign-in/ |
| D2 | App shell and opening screen | D2-app-shell.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D2-app-shell/ |
| D3 | Body status model (exploration, not step 1) | D3-body-status.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D3-body-status/ |
| D4 | Today over the body (later step, redrawn on the owner's comment) | D4-today.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D4-today/ |
| D5 | Nutrition in depth (later step) | D5-nutrition.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D5-nutrition/ |
| D6 | Log anything from one + (later step) | D6-log.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D6-log/ |
| D7 | Coach by sport (later step) | D7-coach.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D7-coach/ |
| D8 | Connections and Settings, shorter (later step) | D8-connections-settings.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D8-connections-settings/ |

Each folder holds the approved page (version 1797190790-3ed6, approved 2026-12-13: both palettes at WCAG 2.2 AA, tissue-coloured 3D body). The 3D models it loads (`anatomy/*.b64.txt`, open-anatomy-3d 0.1.0, CC BY 4.0) stay in the artifact only; they are too large for the repo.

## Deviations

| D-ID | what the code does instead | authorised by | kit |
|---|---|---|---|
| D1, D2 | No in-app theme switch: the app follows the device's light or dark setting only (no settings screen in step 1) | owner, 2026-12-13 | after 2026-12-13-002-feat-first-release-step1-foundation-plan |
| D6 | Log a meal: the owner waits on screen with the elapsed time; no "you can leave this screen" job | owner, 2026-12-22 (decision 29); accepted on production 2026-12-23 | synced 2026-12-23 |
| D6 | Log a meal: a typed free-text meal replaces the "Or type one food" pick list | owner, 2026-12-22 (decisions 31, 35); accepted on production 2026-12-23 | synced 2026-12-23 |
| D5 | Nutrition: per-meal AI error line, photo and typed running-average band, fast-day state, meal edit and delete with "changed on", unsent captures list, built from kit parts | owner, 2026-12-22 (decision 31); accepted on production 2026-12-23 | synced 2026-12-23 |
| D8 | Settings: a Targets section (day type per weekday, goal phase, fasting windows, factors marked default, resulting targets with weight and date, history), built from kit parts | owner, 2026-12-22 (decision 31); accepted on production 2026-12-23 | synced 2026-12-23 |
| D2, D8 | First-login onboarding asks height, birth date, sex, body weight and time zone, built from kit parts | owner, 2026-12-22 (decisions 25, 31); accepted on production 2026-12-23 | synced 2026-12-23 |
| D5, D6 | Check the proposal, Added to today and the Nutrition day: the energy level shrinks to its content (at most about 24 px between the "Top end" line and the figure, never above 560, 420 and 380 px) instead of a fixed height; nearly full and over the top end are unchanged | owner, 2026-12-22 (D6), 2026-12-23 (D5); accepted on production 2026-12-23 | synced 2026-12-23 |
| D2 | Home names the steps that are live now: Foundation and Meals and targets "Live", Medication, supplements and care "Next", with the sentence "Meals and targets are live. Medication, supplements and care come next." | owner, accepted on production 2026-12-23 | synced 2026-12-23 |
| D5, D6, D8 | The layouts of Nutrition, Log a meal, Check the proposal, Working and cost, and Settings are replaced by `docs/design/2026-12-23-laptop-layouts/` | owner, 2026-12-23; accepted on production 2026-12-23 | synced 2026-12-23 |
| D5, D6, D8 | Wide windows and dialogs: the columns of Nutrition, Log a meal, Check the proposal and Settings fill the window instead of stopping at 1,680 px (notes keep 760 px); from 1,200 px the erase sheets and the messages are 460 px wide, as Working and cost, which is narrower only where the energy column is | owner, 2026-12-23; accepted on production 2026-12-23 | synced 2026-12-23 |
| D6 | Working and cost shows the token total only, without the split into tokens sent and tokens in the answer | owner, 2026-12-23 | synced 2026-12-23 |
