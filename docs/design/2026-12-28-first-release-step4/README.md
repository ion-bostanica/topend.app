# Designs — sleep and training from Garmin (step 4)
Ask: step S4 of the first release (`docs/plans/2026-12-13-001-feat-first-release-plan.md`, R36 to R39, R73, R87) with the owner's answers of 2026-12-28 (`docs/storms/2026-12-28-first-release-step4-garmin/answers.md`).
Design base: TopEnd — UI kit, https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot, through `web/css/kit.css`
Plan: `docs/plans/2026-12-28-001-feat-garmin-connection-plan.md` (D2, the erase sheets of D3); `docs/plans/2026-12-28-002-feat-sleep-training-screen-plan.md` (D1, the rest of D3)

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
| D1 | A day never fetched says "Not fetched yet" and has no note that the watch has not sent it; an older day says when it was fetched, without "with the first sync" | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
| D1 | When another kind than activities is missing: "<Kinds> could not be read. The last sync that worked was <time>. TopEnd tries again in an hour." | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
| D1 | Stopped by a restore: "It stopped, since a backup was restored. The last sync was <time>. What is saved stays below." | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
| D1 | The note about the key's end shows below another problem's note, and after the last day it says "Your Garmin key has ended" | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
| D1 | Without a profile and an erase to undo: "No body data or targets." with Set up; without an undo left, the half-sentence about it is left out | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
| D1 | No Body Battery at bedtime leaves out "at bedtime"; a missing resting heart rate is named with the other missing measures | Ion Bostanica, 2026-12-29 (planning question) | after 2026-12-28-002-feat-sleep-training-screen-plan |
