# Designs — sleep and training from Garmin (step 4)
Ask: step S4 of the first release (`docs/plans/2026-12-13-001-feat-first-release-plan.md`, R36 to R39, R73, R87) with the owner's answers of 2026-12-28 (`docs/storms/2026-12-28-first-release-step4-garmin/answers.md`).
Design base: TopEnd — UI kit, https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot, through `web/css/kit.css`
Plan: `docs/plans/2026-12-28-001-feat-garmin-connection-plan.md` (D2, the erase sheets of D3); `docs/plans/2026-12-28-002-feat-sleep-training-screen-plan.md` follows (D1, the rest of D3)

| D-ID | screen / flow | prompt | kit page | approved | artefacts |
|---|---|---|---|---|---|
| D1 | Sleep and training: the day, the week, an older day, the sync | D1-sleep-and-training.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step4-day | 2026-12-28 | D1-sleep-and-training/ |
| D2 | Garmin in Settings: connect, the key, the sync | D2-garmin-settings.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step4-connect | 2026-12-28 | D2-garmin-settings/ |
| D3 | Nutrition's training line, More, erasing sleep and training | D3-nutrition-more-erase.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step4-nutrition-plan | 2026-12-28 | D3-nutrition-more-erase/ |

The three share one page of the kit, `docs/design/kit/step4/`, so each folder names its states there instead of holding a copy.

## Deviations

| D-ID | what the code does instead | authorised by | kit |
|---|---|---|---|
| D2 | After a restore the Sync line reads "Stopped, since a backup was restored"; the drawing has only the words for an erase | Ion Bostanica, 2026-12-28 (storm README, Answers) | after 2026-12-28-001-feat-garmin-connection-plan |
