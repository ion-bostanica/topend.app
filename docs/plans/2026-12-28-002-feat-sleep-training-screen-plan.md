---
title: Sleep and training screen - Plan
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-28-first-release-step4-garmin
execution: code
storm: docs/storms/2026-12-28-first-release-step4-garmin
design_manifest: docs/design/2026-12-28-first-release-step4/README.md
---

# Sleep and training screen - Plan

## Goal Capsule

- **Objective:** The owner sees every night and workout by day in TopEnd, and a recorded workout raises that day's calorie target when it beats the plan.
- **Means:** a tab of its own (D1), one line in Nutrition (D3), and the rule "plan or recording" in the nutrition module, fed by the wearable module (AD2, KTD1).
- **Authority:** the approved folder `docs/storms/2026-12-28-first-release-step4-garmin/` with its design, then this plan, then the code.
- **Stop when:** a day without a recording would get another target than today, a night or an activity would have to reach an AI provider, or a state of D1 or D3 cannot be built as drawn.
- **Execution profile:** one PR, the second and last of step 4.

## Product Contract

### Summary

A new tab, Sleep & training, shows the last seven nights, one day with its night, recovery and activities, and any older day. It says how the sync stands and can start it, or fetch one earlier day again. Nutrition names the training energy in a day's target and where it comes from.

### Problem Frame

Since the first plan the nights and activities are saved, but no screen shows them and the target still uses only the planned training energy. The first real fetch answered what this plan needed: a whole year came, and one activity compared in Garmin Connect showed that Garmin's energy contains the resting part.

### Requirements

The lines are the approved ones, word for word. What they say about Settings and about the service's own sync is live since the first plan.

**The screen**

- R73. The app shall show the saved nights and activities by day, with the date of the last sync that worked, on a tab of its own between Nutrition and More, with the last seven nights and any older day back to the first day fetched. (after merge)
- R39. If a sync fails or Garmin refuses the key, then the app shall keep showing the last saved data and shall say when the last sync worked. If Garmin could not be reached, then the service shall try again after an hour.
- R111. The service shall never send the saved key to the browser, to the export or to a log. When the owner removes the key, the service shall delete it at once and stop the sync, the saved nights and activities shall stay, and Sleep and training shall say that Garmin is not connected.
- R112. From fourteen days before the key's last day, the app shall name that day on Sleep and training and in Settings and offer to enter a new key. If Garmin refuses the key, then the app shall say that a new key is needed, apart from the message that Garmin could not be reached.
- R113. When Garmin is connected, the service shall fetch today and yesterday first and then earlier days back to the first day, on its own and also after a restart, and the app shall show how far it has come. When the owner sets an earlier first day, the service shall fetch the days in between.
- R116. If Garmin answers that there were too many requests, then the service shall stop, keep every day it has completed, go on no earlier than the time Garmin names, or after an hour if it names none, and the app shall name that time.
- R122. When sleep and training are erased, the sync shall stop until the owner starts it again with a first day, also after an undo or a new key, and Sleep and training shall say that it is stopped. A sync that runs at that moment shall save nothing more. If days were fetched again before an undo, then the app shall say so first and the newer record of a day shall stay. After such an undo those days shall count as not complete, so that the next sync compares them with Garmin again.

**The day's target**

- R87. While a day is not complete, the app shall use in its target the higher of the day type's planned activity energy and the energy recorded for the day. For a complete day the app shall use the recorded energy, or the planned energy if nothing was recorded. (after merge)
- R119. The service shall save an activity's energy without its resting part, once a real activity has shown that Garmin's figure contains it, and shall count a session of several sports once. (after merge)
- R126. Nutrition and Sleep and training shall name the training energy in a day's target and whether it is planned or recorded. (after merge)

**A day again**

- R125. When the owner asks to fetch an earlier day again, the service shall replace that day with what Garmin holds then. (after merge)

### Scope Boundaries

- Not included, as approved: Training Readiness, a minute-by-minute night, routes and places, trends, entering a night or workout by hand, any use by the AI, reminders.
- Live since `docs/plans/2026-12-28-001-feat-garmin-connection-plan.md`: the Garmin block in Settings (D2), the erase sheets of D3, the export and the sync itself.
- Missing Body Battery values of older nights are a defect with its own fix (`fix/fix-garmin-body-battery-history`); the screen only has to live with a missing value.
- debt: `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function several times — one helper — TopEnd

### Acceptance Examples

- AE1. **Covers R87.** Given a day type with 500 kcal planned, when 300 kcal are recorded this morning, then today's target keeps 500 kcal, planned. When 650 kcal are recorded in the evening, then it has 650 kcal, recorded.
- AE2. **Covers R87.** Given a complete day with 500 kcal planned, when 300 kcal were recorded, then its target has 300 kcal, recorded. When nothing was recorded, then it has 500 kcal, planned.
- AE3. **Covers R119.** Given an activity with 300 kcal of which 40 are its resting part, then it counts as 260 kcal in its row and in the target.
- AE4. **Covers R125.** Given a complete day whose activity was deleted in Garmin, when the owner taps Fetch this day again, then the activity is gone and the day's target uses the plan.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `wearable` beside `nutrition` and `care`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). SPEC-04 and SPEC-05 in `docs/specs/topend.md` get what is built. Only `wearable` depends on `nutrition`.
- **Where** — `api/src/main/java/app/topend/api/wearable/**` and its tests; `api/src/main/java/app/topend/api/nutrition/**` (activity port, targets); `api/src/main/java/app/topend/api/data/**` (the part, the undo question, the step before an erase); `deployment/topend-restore.sh`, `deployment/README.md`; `docs/dbml/wearable.dbml`; `web/js/sleep.js`, `web/js/settings.js`, `web/js/shell.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`; `web/tests/**`.
- **Reuse** — every `Records` bean is exported and erased (`Records.java`): follow. An undo already keeps the newer of two records with one id (`MongoErasedRecords.java:81`): follow. Zone from the profile (`ProfileOwnerZone.java`): follow. Activity port (`PlannedActivityEnergy.java`): extend. Minute runner (`EraseRunner.java`): follow. Part list and erase words (`web/js/settings.js:385`): extend. Tabs and live steps (`web/js/shell.js:11`): extend. Level, week and bands (`web/js/log.js`): share. Outside call with its own web client (`FdcClient.java`): follow.
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function several times — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD2. A wearable module of its own records nights and activities, and nutrition decides whether plan or recording counts (`docs/adr/0022-recorded-training-counts-in-the-days-target.md`)

### Key Technical Decisions

- KTD1. `ActivityEnergyPort` changes its question: for a range of dates it answers the energy recorded on each day and whether the day is complete. `wearable` implements it from its stores alone, so no bean waits for another in a circle. The planned energy comes from the settings inside `nutrition`, and `PlannedActivityEnergy` goes.
- KTD2. The rule of R87 is one function in `nutrition`'s domain. A day without a saved record is not complete. At a tie the recording is named, as `counted` in the drawing does; a recording of 0 never counts.
- KTD3. A target is read with one question for the whole range, not one for each day.
- KTD4. The energy of an activity is `kcal` less `restingKcal`, not below 0; without a resting part it is `kcal`. The rule stands once, in `wearable`'s domain. The export keeps both saved figures.
- KTD5. `DayTarget` keeps `activityKcal` and `activitySource` and gains `plannedActivityKcal`, `recordedActivityKcal` (0 when nothing is recorded) and `dayComplete`. Both screens word their sentence from these fields, through one shared function, and never work the rule out again.
- KTD6. A day fetched again is a wish of the run that carries its date. It is served after a running piece and before any earlier day (R120's order), and it leaves the wish list when its piece is saved or the run ends. A saved piece of it does not count as the fetch of today and yesterday. A restart (`Wish.restart`) empties the list, so no date outlives an erase or a change of key. The state names the open dates as `fetching`, so the screen knows the end of a fetch, also after a reload and during a first fetch.
- KTD7. The day's answer holds Garmin's own words for kinds, effects and heart rate variability. The words on screen live in `sleep.js`; a kind it does not know is shown as its own word with spaces and a capital, an unknown effect or status shows nothing.
- KTD8. The screen reads the week of the last seven nights in one request, an older day in one of its own, and the targets of the same dates from the present address. If the targets fail, the days still show, without the block about the target. While an older day is read, the shown day stays and Show is busy; if that read fails, the shown day, the week and the picked date stay and a message says so. `loading` and `load-failed` are for the first read only.
- KTD9. `sleep.js` keeps its state in memory only and drops it on sign-out, on an erase and on an undo, as `nutrition.js` does. Nothing of a night is kept on the device.
- KTD10. The words for times, failures and the key's end are shared with Settings' Garmin block: `garmin.js` exports them, and `sleep.js` builds no second copy.
- KTD11. `web/tests/fixtures/garmin.json` and a new `sleep-days.json` are the contract between service and app: a service test compares its real answer's fields with them, and the browser tests answer from them. Every value is invented.
- KTD12. No markup carries a `style` attribute (`SecurityConfig.java:36`), also where the drawing has one; values that vary go through `data-v` and `applyVars`.

### Addresses

Under `/api`, for the signed-in owner only, with the CSRF header for the change. Without a profile both answer 409 `noZone`.

| Address | Answer |
|---|---|
| `GET /wearable/days?from&to` | 200, one entry for each date, oldest first, at most 31; 400 for another range |
| `POST /wearable/days/{date}/fetch` | 202 the state of `GET /wearable/garmin`; 409 `notConnected`, `stopped`, `refused` or `limited`; 422 `date` when it is ahead of today or before the first day |

An entry: `date`, `savedAt` (null when the day was never fetched), `complete`, `night` (`start`, `end`, `deepMin`, `lightMin`, `remMin`, `awakeMin`, `unmeasuredMin`, `score`; null without a night), `napMin`, `hrv` (`lastNight`, `balancedLow`, `balancedHigh`, `status`), `bodyBattery` (`atBedtime`, `onWaking`), `restingHeartRate`, `activities` in the order they began: `id`, `kind`, `start`, `seconds`, `meters`, `kcal` (KTD4), `averageHeartRate`, `highestHeartRate`, `load`, `aerobicEffect`, `anaerobicEffect`, `effectLabel`. `GET /wearable/garmin` gains `fetching`, the dates of KTD6.

### High-Level Technical Design

```mermaid
flowchart LR
  subgraph wearable
    ST[saved days and activities] --> EN[energy without the resting part]
  end
  subgraph nutrition
    PL[planned energy of the day type] --> RU{day complete?}
    RU -->|no| HI[the higher one]
    RU -->|yes| RE[the recording, or the plan if there is none]
    HI --> DT[day target]
    RE --> DT
  end
  EN --> RU
  DT --> NU[Nutrition line]
  DT --> SC[Sleep & training]
  ST --> SC
```

### Words the drawing does not have

The owner approved these on 2026-12-29; the manifest's `## Deviations` holds them for the kit.

| When | What the screen says |
|---|---|
| A day never fetched (`savedAt` null) | "Not fetched yet" in place of "Fetched <time>", without the note that the day is not complete; "No night from your watch yet" stays as drawn |
| An older day | "Fetched <time>", without "with the first sync" |
| `part` with another kind than activities missing | "<Kinds> could not be read. The last sync that worked was <time>. TopEnd tries again in an hour." |
| Stopped by a restore | "It stopped, since a backup was restored. The last sync was <time>. What is saved stays below." |
| The key ends within 14 days and there is another problem | both notes, the problem first |
| The key's last day has passed | "Your Garmin key has ended", in Settings' words |
| No profile and no erase that can be undone | "No body data or targets." with Set up, as Today says it |
| Sleep and training erased, no undo left | the half-sentence about the undo is left out |
| No Body Battery at bedtime | "at bedtime" is left out; without a value on waking the measure is named as missing |
| No resting heart rate | it is named with the other missing measures |

### Assumptions

- The fix `fix/fix-garmin-body-battery-history` changes the same module. Whichever merges second takes the other in; neither needs the other's code.
- Every activity Garmin answers has a distance, also strength training; 0 shows no distance.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | Plan or recording in a day's target | `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java` | none | 40–60 |
| U2 | The days' address, and a day fetched again | `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/garmin.json`, `web/tests/fixtures/sleep-days.json` | U1 | 45–70 |
| U3 | The tab with a day, the week and an older day | `web/js/sleep.js`, `web/js/shell.js`, `web/js/log.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/sleep.spec.js`, `web/tests/shell.spec.js`, `web/tests/offline.spec.js`, `web/tests/layout.spec.js`, `tests/d1-sleep.browser.mjs`, `tests/d2-shell.browser.mjs` | U2 | 60–80 |
| U4 | How the sync stands, on the screen | `web/js/sleep.js`, `web/js/garmin.js`, `web/js/settings.js`, `web/css/kit.css`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/erase.spec.js`, `tests/d1-sleep.browser.mjs` | U3 | 60–80 |
| U5 | Nutrition's training line, and More | `web/js/nutrition.js`, `web/js/shell.js`, `web/tests/nutrition.spec.js`, `web/tests/shell.spec.js`, `tests/d5-nutrition.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-privacy.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs` | U1, U3 | 25–45 |

### U1. Plan or recording in a day's target

- **Goal:** A day's target counts the planned or the recorded training energy by R87, and says both figures and which one counts.
- **Turns:** 40–60.
- **Requirements:** R87, R119, R126.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java`
- **Approach:**
  1. The port, the rule and the fields of KTD1 to KTD3 and KTD5.
  2. In `wearable`: the energy of an activity (KTD4), a read of activities by a range of days, and an adapter of its own for the port. `WearableModuleTest` allows `nutrition` to this adapter beside the profile's one, and to no other class.
- **Files outside Placement:** `EveryCollectionHasAKindTest` builds the nutrition services by hand.
- **Patterns to follow:** `WatchOwnerZone` as an adapter towards `nutrition`; `WatchDayStore.between` for a range.
- **Test scenarios:**
  - Covers AE1, AE2 and AE3, through `GET /nutrition/targets` against a real database.
  - The recording equals the plan on an open day: recorded. A plan of 0 and nothing recorded: 0 kcal, planned.
  - A past day that is not complete uses the higher one, as today does.
  - A day the service never fetched, and a day ahead: the plan, not complete.
  - Two activities on one day are added up; one from 23:50 to 00:40 counts on the day it began.
  - A resting part larger than the energy counts 0; an activity without energy counts 0.
  - The activity's part of the target takes the phase's share as the planned one did.
  - After an erase of sleep and training every past target is the planned one again, and after the undo it is the recorded one.
  - A range of 366 days asks the wearable stores once each.
  - A profile without Garmin gets the targets it had before this change.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and `WearableModuleTest` still finds nobody outside `wearable` that knows it.

### U2. The days' address, and a day fetched again

- **Goal:** The app can read saved days with their nights and activities, and ask for one earlier day again.
- **Turns:** 45–70.
- **Requirements:** R73, R111, R119, R125.
- **Dependencies:** U1
- **Files:** `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/garmin.json`, `web/tests/fixtures/sleep-days.json`
- **Approach:**
  1. `GET /wearable/days` from the two stores, with the entry under Addresses.
  2. The dated wish of KTD6 in `SyncRun`, asked through the same checks as `syncNow`; several dates wait in the order they were asked for, and the same date waits once.
  3. The two fixtures of KTD11.
- **Files outside Placement:** none.
- **Patterns to follow:** `GarminController`, `GarminProblems`, `GarminAnswer`; `SyncScenarios` with `FakeGarmin`.
- **Test scenarios:**
  - Seven days: one with everything, one without a night, one without a watch, one never fetched, each with its own entry.
  - A range of 31 days answers, 32 days and a reversed range give 400.
  - Covers AE4. The older day is replaced, and its newer `savedAt` is in the next answer.
  - A complete day fetched again alone stays complete, because later days have watch data.
  - One kind fails for that day: the others are saved, the day is not complete, and the state says `part` with that kind.
  - A saved night that Garmin no longer has stays; an activity it no longer has goes.
  - During a first fetch the asked day comes before the next earlier piece, and the first fetch goes on after it.
  - Two taps on one day fetch it once; two days are both fetched.
  - `fetching` holds the date from the answer 202 until its piece is saved, and is empty after a run that failed.
  - Not connected, stopped, refused and limited answer 409 with their code; tomorrow and a day before the first day answer 422 `date`.
  - An erase while the day is read: nothing of it is saved.
  - A date waits behind a running piece, sleep and training are erased, and the sync starts again with a later first day before that piece returns: the date is not fetched and `fetching` is empty.
  - A sync asked for while a dated day is read still fetches today and yesterday.
  - No answer holds the key, a place, an activity's name or an account name. Without the owner's sign-in 401, without the CSRF token 403.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and both fixtures have the fields of the real answers.

### U3. The tab with a day, the week and an older day

- **Goal:** The owner opens Sleep & training between Nutrition and More, sees last night with its recovery and today's activities, and can go to any saved day.
- **Turns:** 60–80.
- **Requirements:** R73, R119, R126.
- **Dependencies:** U2
- **Design: D1**
- **Files:** `web/js/sleep.js`, `web/js/shell.js`, `web/js/log.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/sleep.spec.js`, `web/tests/shell.spec.js`, `web/tests/offline.spec.js`, `web/tests/layout.spec.js`, `tests/d1-sleep.browser.mjs`, `tests/d2-shell.browser.mjs`
- **Approach:**
  1. `sleep.js` from `weekHtml`, `nightHtml`, `bodyHtml`, `actRow`, `trainHtml`, `olderHtml` and `sleepHtml` of `docs/design/kit/step4/page.js`, with the reads of KTD8 and the words of KTD7. It also reads `GET /wearable/garmin` once when it opens, for the first day the older day's field can take. Level, week and bands come from `log.js`.
  2. The shell gets the tab, its address, and `sleep` in its lists of screens to forget; the offline shell gets the file.
  3. The rest of `docs/design/kit/step4/sleep.css` goes into `kit.css`.
  4. The sentence about plan and recording is one function in `log.js`, worded as `counted` in the drawing, so U5 shares it.
  5. When the app comes back into view, the screen reads the days and targets again; when the date has changed, also at midnight with the app open, it goes to the new today.
- **Files outside Placement:** `web/js/log.js` holds the shared helpers; `tests/*.browser.mjs` are the side-by-side checks against the kit.
- **Patterns to follow:** `mount`, `reset` and `forget` in `web/js/nutrition.js`; `watchDay` and `newDay` in `web/js/today.js`; `tests/d2-garmin.browser.mjs` for states drawn from the fixture.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - `day`: the week with its line at 8 hours, the night with its parts, four recovery bands, the target's block with the plan.
  - `workout`: a recorded activity that beats the plan; the block says recorded and names the plan.
  - `gaps`: each measure that is missing is named once; no bedtime value, no value on waking, no resting heart rate.
  - `earlier`: a nap line; Back to today brings today back.
  - `not-worn`: no night, no recovery, no activity recorded, the plan counts.
  - `incomplete`: the day says it is not complete, and the higher of plan and recording counts.
  - `older`: a day picked by its date; the field takes no day before the first one fetched and none after today.
  - A day never fetched: the approved words, and nothing blames the watch.
  - `loading`, `load-failed` with Load again, `offline` with its sentence and without a request.
  - The read of an older day fails: the shown day, the week and the picked date stay.
  - The app left open in the evening comes back into view the next morning: today and last night are the new ones.
  - An activity without distance, load, heart rate or effect shows no empty label; a kind the app does not know is readable; a name with `<` in it is text.
  - A night over midnight, over a clock change, and times in the profile's zone on a device in another one.
  - The targets fail: night and activities show, the target's block does not.
  - A session that ended leads to the sign-in; after another sign-in no old night flashes up.
  - Five entries fit the tab bar at 375 px, and the Log button stays in the middle.
  - Everything works under the production header of `web/tests/csp.js`.
- **Verification:** `(cd web && npx playwright test)` is green, and the week, the night, the recovery bands, the activities and the target's block look as in `docs/design/kit/step4/` side by side at 375, 1440 and 2550 px in dark and light. The whole screens are compared in U4, which adds their sync line.

### U4. How the sync stands, on the screen

- **Goal:** The owner reads on Sleep & training when the last sync worked and what is wrong, and can sync or fetch the shown day again there.
- **Turns:** 60–80.
- **Requirements:** R73, R39, R111, R112, R113, R116, R122, R125.
- **Dependencies:** U3
- **Design: D1**
- **Files:** `web/js/sleep.js`, `web/js/garmin.js`, `web/js/settings.js`, `web/css/kit.css`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/erase.spec.js`, `tests/d1-sleep.browser.mjs`
- **Approach:**
  1. `troubleHtml`, `canSync` and `syncLine` of the drawing, and its empty screens, with the shared words of KTD10. The note about the key's end is worked out from the key's last day, apart from the trouble.
  2. While a sync or a fetch runs, the screen asks for the state every two seconds as Settings does, reads the days again when it ends, and then says "Synced" or "Fetched" as drawn.
  3. An erase and an undo in Settings drop what the screen holds (KTD9). The day an erase can be undone until comes from the list of erases Settings reads.
  4. When the reads answer 409 `noZone`, the profile is gone: the screen reads the list of erases and shows `erased-all` while an erase of everything can be undone, otherwise the approved note with Set up.
  5. A button to Settings calls the shell's `go('settings', 'garmin')`; `settings.js` takes this `arg` as `care.js` does, and brings the Garmin heading into view with the focus. Without it Settings opens as today.
- **Files outside Placement:** `web/js/garmin.js` holds the words this screen shares.
- **Patterns to follow:** `ended`, `missing` and the asking in `web/js/garmin.js`; `readErases` in `web/js/settings.js`.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - `none`: Connect Garmin leads to Settings. `first`: how far back it has come, and the older day's field goes no further.
  - `syncing`: a second tap sends nothing. `synced`: the new night is on the screen before the message.
  - `no-night`: each of the four hints the drawing has, by the sync's state.
  - `failed`, `part` with activities missing and with sleep missing, `limited` with its time and without Sync now: the saved days stay on the screen.
  - `refused` and `ends`: 14 days before the key's last day it shows, at 15 it does not; both lead to the new key.
  - Garmin cannot be reached nine days before the key's last day: both notes show. The day after the last day: the key has ended.
  - At 375 px the Garmin heading in Settings is in view and has the focus after Enter a new key, Connect Garmin and Start again in Settings.
  - `removed`: Garmin is not connected, and every saved day still shows.
  - `erased` and `erased-all`: no day is left on the screen, and the undo's last day is named while there is one. Both with the 409 `noZone` the service really gives after everything is erased.
  - No profile and nothing to undo: the note with Set up.
  - `stopped-undone`: the days are back and the sync is stopped; stopped by a restore says so.
  - Fetch this day again: on an earlier day only; it says that it fetches, also after a reload; it ends with the new values, with a failure, with `limited`, and with `stopped` on another device.
  - Leaving the tab ends the asking; coming back shows how it stands now.
  - Settings' Garmin block shows the same words as before.
- **Verification:** all twenty-four states of D1, U3's and U4's, are compared side by side with `docs/design/kit/step4/` at 375, 1440 and 2550 px in dark and light, with no difference but the approved words, and `node tests/d2-garmin.browser.mjs` still passes.

### U5. Nutrition's training line, and More

- **Goal:** Nutrition names the training energy in the shown day's target and its source, and More says that step 4 is live.
- **Turns:** 25–45.
- **Requirements:** R126.
- **Dependencies:** U1, U3
- **Design: D3**
- **Files:** `web/js/nutrition.js`, `web/js/shell.js`, `web/tests/nutrition.spec.js`, `web/tests/shell.spec.js`, `tests/d5-nutrition.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-privacy.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs`
- **Approach:**
  1. The line under the date, as `nutritionHtml` in the drawing words it, through U3's shared function.
  2. More counts four live steps and names the next one, and its Settings entry names Garmin, as `moreHtml` has them.
  3. Two side-by-side checks move off port 4190, which Node's `fetch` refuses, to a free pair of ports each.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks against the kit.
- **Patterns to follow:** `dayScreen` in `web/js/nutrition.js`.
- **Test scenarios:** at 375 and 1440 px in dark and light with the accessibility check:
  - `nutrition-plan`: planned, without an activity yet, and with one below the plan.
  - `nutrition-recorded`: recorded on an open day and on a complete one.
  - A complete day with nothing recorded says so. A day without a target, and a day the targets could not be read for, have no line.
  - The line follows the day when the owner goes to another one, and the new values after a sync.
  - `more`: "4 of 7 steps are live. Goals, habits and dependencies come next."
  - `d8-privacy` and `d1-laptop-layouts` run without a port given.
- **Verification:** `nutrition-plan`, `nutrition-recorded` and `more` are compared side by side with `docs/design/kit/step4/` at 375, 1440 and 2550 px in dark and light.

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: Chrome; the owner chooses the Google account.
3. After deploy (R73, R87, R119, R125, R126): the session checks https://topend.app with a script in the page that gives back only yes or no and counts: the week and one older day answer, a day with a recording counts by the rule of R87, its sentence stands in Nutrition and on the tab, and Fetch this day again ends with a newer `savedAt`. The session takes no picture and reads no text of these screens, because a value of a real night or activity must reach no AI provider, the repository or a pull request. Route: Chrome.
4. After step 3: the owner looks through today, the week, an older day and Nutrition's training line, compares one day with Garmin Connect, and accepts step 4 or names what is missing. Route: the session's question.
5. After the acceptance: the session sets S4 to Done in `docs/roadmap/first-release/ledger.md` through a documents-only pull request. Route: `gh` CLI.

## Risks

| Risk | Score | Answer |
|---|---|---|
| Past targets change more than the owner expects | P2×I2 = 4 | It is an approved warning; both screens name plan, recording and which one counts (R126). |
| A target changes for a day without a recording | P1×I3 = 3 | U1 compares the targets of a profile without Garmin before and after. |
| The year's read makes the targets slow | P1×I2 = 2 | KTD3, with a test that counts the questions. |
| The Body Battery fix and U2 change the same files | P2×I1 = 2 | Whichever merges second takes the other in and runs every test again. |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API | `(cd api && ./mvnw -B verify)` | U1, U2 |
| Web app | `(cd web && npx playwright test)` | U3, U4, U5 |
| Design | `node tests/d1-sleep.browser.mjs`, `node tests/d5-nutrition.browser.mjs`, `node tests/d5-more.browser.mjs`, `node tests/d2-shell.browser.mjs`, `node tests/d2-garmin.browser.mjs`, `node tests/d8-privacy.browser.mjs`, `node tests/d1-laptop-layouts.browser.mjs`, and side-by-side pictures against `docs/design/kit/step4/` | U3, U4, U5 |
| Production | the steps under `## Operator steps` | real nights, activities and targets |

## Definition of Done

- Every unit's test scenarios pass, those of the API and web app gates in CI and those of `tests/*.browser.mjs` through the design gate, and each R-line is met by a unit that cites it.
- Every drawn state of D1, and `nutrition-plan`, `nutrition-recorded` and `more` of D3, exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- No real key, night or activity stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up is gone from the diff.

## Tail

One PR from `wave/first-release-step4-screen`.
