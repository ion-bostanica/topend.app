---
title: Garmin connection - Plan
type: feat
date: 2026-12-28
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: docs/storms/2026-12-28-first-release-step4-garmin
execution: code
storm: docs/storms/2026-12-28-first-release-step4-garmin
design_manifest: docs/design/2026-12-28-first-release-step4/README.md
---

# Garmin connection - Plan

## Goal Capsule

- **Objective:** The owner enters a Garmin key once in Settings, and TopEnd then keeps every night, its recovery measures and every activity in the encrypted database, up to date by itself.
- **Means:** a `wearable` module beside `nutrition` and `care` (AD1, AD2), a fifth part "Sleep and training" for export, erase and undo, the Garmin block of D2 and the erase sheets of D3.
- **Authority:** the approved folder `docs/storms/2026-12-28-first-release-step4-garmin/` with its design, then this plan, then the code.
- **Stop when:** a figure of a day's target changes, the key would have to reach the browser, or a state of D2 cannot be built as drawn.
- **Execution profile:** one PR, the first of two. The second plan, `2026-12-28-002-feat-sleep-training-screen-plan`, is written after the first real sync, because the target rule needs what Garmin really answers.

## Product Contract

### Summary

Settings gains a Garmin block: connect, sync now, a new key, an earlier first day, remove. The service fetches in the morning and on request, first today and yesterday, then back to the first day. The new records are in the export, can be erased as a part of their own, and an undo brings them back.

### Problem Frame

The nights and workouts lie only in Garmin's app, so TopEnd plans food without them. Nothing can be tried with real data before the owner has made a key, so the connection ships first and alone.

### Requirements

The lines are the approved ones, word for word. What a line says about the screen "Sleep and training" or about Nutrition is built by the second plan (Scope Boundaries).

**The key**

- R12. The sign-in secrets and the AI providers' keys shall be kept in a secret store and the Garmin key in the encrypted database; none of them shall be in a repository file, shown or logged.
- R110. When the owner enters a Garmin key with its last day and the first day to fetch, the app shall check the key with Garmin and save it only if Garmin accepts it. If not, then the app shall say whether Garmin refused the key or could not be reached, and shall keep what was entered in the fields. (after merge)
- R111. The service shall never send the saved key to the browser, to the export or to a log. When the owner removes the key, the service shall delete it at once and stop the sync, the saved nights and activities shall stay, and Sleep and training shall say that Garmin is not connected.
- R112. From fourteen days before the key's last day, the app shall name that day on Sleep and training and in Settings and offer to enter a new key. If Garmin refuses the key, then the app shall say that a new key is needed, apart from the message that Garmin could not be reached.

**The sync**

- R36. The app shall read sleep and training data from Garmin with the owner's key once a day, in the morning of the profile's time zone, and on request. (after merge)
- R37. The app shall save each night with its start and end, its minutes of deep, light and REM sleep, awake and not measured, its naps, sleep score, Body Battery, heart rate variability and resting heart rate, and each activity with its kind, start, length, distance, energy, heart rate, load and training effect, as far as Garmin has them. (after merge)
- R38. When a sync runs, the app shall fetch today, yesterday and every earlier day that is not complete, and replace what it saved for them. A day is complete when it was fetched after it ended, every kind of data was read for it in that fetch, and Garmin then held watch data for a later day. A day is Garmin's own calendar day, and the app shall fetch up to the latest day Garmin has begun; clock times are shown in the profile's time zone. A complete day shall be fetched again only when the owner asks for it. A repeated sync shall create no duplicates.
- R39. If a sync fails or Garmin refuses the key, then the app shall keep showing the last saved data and shall say when the last sync worked. If Garmin could not be reached, then the service shall try again after an hour.
- R113. When Garmin is connected, the service shall fetch today and yesterday first and then earlier days back to the first day, on its own and also after a restart, and the app shall show how far it has come. When the owner sets an earlier first day, the service shall fetch the days in between. (after merge)
- R114. If last night is not in the morning's sync, then the service shall ask again every hour until noon.
- R115. If one kind of data cannot be read, then the service shall save the others, keep what it has of that kind, say which kind is missing, not count the sync as one that worked, and try again after an hour.
- R116. If Garmin answers that there were too many requests, then the service shall stop, keep every day it has completed, go on no earlier than the time Garmin names, or after an hour if it names none, and the app shall name that time.
- R117. When a complete answer for a day no longer holds an activity saved for it, the service shall remove that activity. If a saved night is missing from a later answer, then the service shall keep it.
- R118. The service shall save none of Garmin's positions, place names, activity names, photos or account names; an activity shall go by its kind.
- R120. If a sync is asked for while one runs, then it shall join the running one if that still has to fetch the days asked for; otherwise those days shall be fetched next, before any earlier day of a first fetch. If the service was down at the time of the daily sync, then it shall run it at its next start.
- R124. While no profile is saved, the service shall not sync.

**Your data**

- R121. The app shall include nights and activities in the export, and shall erase them as the part "Sleep and training" or with everything. Before that erase the app shall say that the sync stops, that past targets return to the planned energy and that Garmin keeps its own copy. Erasing everything shall also delete the Garmin key at once, and an undo shall not bring it back; the app shall say that encrypted backups keep it, normally for seven days.
- R122. When sleep and training are erased, the sync shall stop until the owner starts it again with a first day, also after an undo or a new key, and Sleep and training shall say that it is stopped. A sync that runs at that moment shall save nothing more. If days were fetched again before an undo, then the app shall say so first and the newer record of a day shall stay. After such an undo those days shall count as not complete, so that the next sync compares them with Garmin again.
- R123. The service shall send no night, recovery measure or activity to an AI provider in step 4; the Settings text shall say so for as long as that holds, and the privacy page shall name Garmin as a source.
- R127. When an erase is asked for, the service shall save that the sync is stopped, and for "Everything" delete the key, before the first record is set aside.
- R128. When a backup has been restored, the service shall keep the sync stopped until the owner starts it, and the restore steps in the runbook shall name the Garmin key.

### Scope Boundaries

Built by the second plan, `2026-12-28-002-feat-sleep-training-screen-plan`:

- the screen Sleep and training (D1) and with it the messages of R39, R111, R112, R113, R116 and R122 on that screen; here they stand in Settings;
- Nutrition's training line and More (D3), the target rule (R87, R126), an activity's energy without its resting part (R119), and fetching one earlier day again (R125).

Until then a day's target keeps using the planned training energy, and no figure outside Settings changes.

- debt: `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function several times — one helper — TopEnd

### Acceptance Examples

- AE1. **Covers R38.** Given a sync that already saved the last seven days, all complete but today and yesterday, when the sync runs again, then only today and yesterday are fetched again, no day appears twice and no complete day changes. Given an earlier day that is not complete, that day is fetched again too.
- AE2. **Covers R113, R120.** Given a first fetch that has come back to 1 September, when the owner taps Sync now, then today and yesterday are fetched next, and after them the days before 1 September.
- AE3. **Covers R122, R127.** Given a sync that has read a night but not saved it, when the owner erases sleep and training, then that night is not saved, and nothing is fetched until the owner starts again.
- AE4. **Covers R121.** Given everything erased, when the owner undoes the erase, then nights and activities are back, and Garmin is not connected.
- AE5. **Covers R116.** Given Garmin answers "too many requests" and names 14:05, when it is 13:30, then no request leaves the service and Settings names 14:05.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `wearable` beside `nutrition` and `care`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). SPEC-04 and SPEC-05 in `docs/specs/topend.md` get what is built. Only `wearable` depends on `nutrition`.
- **Where** — `api/src/main/java/app/topend/api/wearable/**` and its tests; `api/src/main/java/app/topend/api/nutrition/**` (activity port, targets); `api/src/main/java/app/topend/api/data/**` (the part, the undo question, the step before an erase); `deployment/topend-restore.sh`, `deployment/README.md`; `docs/dbml/wearable.dbml`; `web/js/sleep.js`, `web/js/settings.js`, `web/js/shell.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`; `web/tests/**`.
- **Reuse** — every `Records` bean is exported and erased (`Records.java`): follow. An undo already keeps the newer of two records with one id (`MongoErasedRecords.java:81`): follow. Zone from the profile (`ProfileOwnerZone.java`): follow. Activity port (`PlannedActivityEnergy.java`): extend. Minute runner (`EraseRunner.java`): follow. Part list and erase words (`web/js/settings.js:385`): extend. Tabs and live steps (`web/js/shell.js:11`): extend. Level, week and bands (`web/js/log.js`): share. Outside call with its own web client (`FdcClient.java`): follow.
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function several times — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD1. Garmin is read with its official key, which the owner types into Settings and which lies in the encrypted database (`docs/adr/0021-garmin-is-read-with-its-official-key.md`)
- AD2. A wearable module of its own records nights and activities, and nutrition decides whether plan or recording counts (`docs/adr/0022-recorded-training-counts-in-the-days-target.md`)

### Key Technical Decisions

- KTD1. Three collections. `wearable_days` holds one document per Garmin calendar day (`_id` = the date): the night, its recovery measures, `complete`, `savedAt`. `wearable_activities` holds one per activity (`_id` = Garmin's activity id) with its day and `savedAt`. Both are `Records` of part `sleep`, with the kinds `watchDays` and `activities`. `wearable_sync` holds one document, `garmin`: the key, its last day, the first day, the sync's state.
- KTD2. `wearable_sync` is the one collection without a kind, so neither the export nor an erase touches it by itself. `EveryCollectionHasAKindTest` names it as the exception, and a test looks for the key in the whole export.
- KTD3. The state has no public type that holds the key next to what the web answer needs: the key is read by the sync only, through a method of its own, and its type prints as `[key]`.
- KTD4. `data` gets an outgoing port `EraseSteps`: the part it stands for, `beforeErase(asked)` and `afterUndo(erasedAt)`. `EraseService.erase` runs `beforeErase` of every covered feature first, then takes the erase's instant, then saves the erase. So whatever a sync still saved before it stopped is older than the instant and is set aside (R122, R127). If a step fails, nothing is erased and the request answers as a failed erase.
- KTD5. Every write of a sync goes through one gate in the module, one at a time, and reads the state again inside it: not stopped, and the same key as at the run's start. Stopping, removing the key and `beforeErase` use the same gate, so after they answered nothing more is saved.
- KTD6. `afterUndo` marks every live day saved since the erase as not complete, so the next sync compares it with Garmin. The newer of two documents with one id already stays (`MongoErasedRecords.java:81`).
- KTD7. One run at a time in the service. It takes the next piece of work in this order: the days somebody asked for, earlier days that have a document but are not complete, days between the first day and today without a document, newest first. A request while a run is on joins it when its days are still ahead, and is put first otherwise (R120).
- KTD8. A piece is at most 31 days and is read with one request per kind (Endpoints), activities page by page. After each piece its days are saved, so a stop loses at most one piece. The first piece of a first fetch is today and yesterday.
- KTD9. A day is complete when it is over in the profile's zone, every kind was read for it in this run, and `includesWellnessData` is true for a later day. How far the first fetch has come is worked out from the days without a document, so it survives a restart without a counter.
- KTD10. The service asks up to the latest date begun anywhere on earth (UTC+14) and saves a day after the profile's today only when Garmin holds data for it. If Garmin answers 400 to such a range, it is asked once more up to the profile's today.
- KTD11. Each kind is merged into the day by itself. A kind that failed keeps what is saved; a kind that answered without a value for a day clears that value, except a saved night with its measures, which stays (R117). A run stops at the first piece in which a kind failed.
- KTD12. Body Battery at bedtime and on waking are the readings of the day report nearest to the start and the end of the night, at most 30 minutes away: one request for 31 days instead of one for each day.
- KTD13. An activity is saved with Garmin's energy and its resting part side by side (`kcal`, `restingKcal`), because which of them counts is settled by the second plan with a real activity. Only named fields are read from Garmin's answers, so names, positions and photos never enter an object of the service (R118). Garmin is asked without the parts of a session of several sports (`excludeChildren=true`).
- KTD14. Only the token exchange decides that Garmin refuses the key: 400, 401 or 403. A 401 on a data request exchanges once more and repeats it; any other failure of a data request is a kind that could not be read. No connection, a time-out or a 5xx on the exchange, or a failure of every kind, means that Garmin could not be reached. 429 anywhere ends the run, with `Retry-After` in seconds or as a date, or an hour.
- KTD15. The access token stays in memory only, for the key it was made with. Logs hold the state, the kind, the status code and counts; never the key, the token, a date's values or an answer's body.
- KTD16. A runner looks every minute, also at start, and starts a run when a profile is saved, a key is there, the sync is not stopped and Garmin does not refuse the key, and: the time to try again has come; or it is 07:00 or later in the profile's zone and today's morning sync has not run; or a day before yesterday has no document. While last night is missing after the morning's sync, the time to try again is an hour later, until noon (R114).
- KTD17. "Last sync that worked" is set when the asked days, today, yesterday and the earlier incomplete days came whole. A first fetch that goes on behind it does not hold it back.
- KTD18. The first day entered with the connect form starts the sync, also after an erase. A new key alone does not start a stopped sync (R122).
- KTD19. `web/tests/fixtures/garmin.json` and `erases.json` are the contract between service and app: a service test compares its real answer's fields with them, and the browser tests answer from them.
- KTD20. No markup carries a `style` attribute (`SecurityConfig.java:36`); values that vary go through `data-v` and `applyVars`.

### Addresses

All under `/api`, for the signed-in owner only, with the CSRF header for every change. Without a profile each but the `DELETE` answers 409 `noZone`.

| Address | Body | Answer |
|---|---|---|
| `GET /wearable/garmin` | | the state below |
| `POST /wearable/garmin/key` | `key`, `lastDay`, `firstDay` (only to connect) | 200 the state; 422 `key`, `lastDay` or `firstDay` for a field that is missing or out of range; 422 `refused`; 503 `unreachable`. Nothing is saved but on 200 |
| `DELETE /wearable/garmin/key` | | 204, also when there is none |
| `POST /wearable/garmin/first-day` | `firstDay` | 200 the state; starts a stopped sync; 422 `firstDay` when it is ahead, before 2000-01-01, or not earlier than the present one while the sync is on; 409 `notConnected` |
| `POST /wearable/garmin/sync` | | 202 the state; 409 `notConnected`, `stopped`, `refused` or `limited` |

The state: `today`, `zone`, `connected`, `lastDay`, `firstDay`, `reachedDay` (null when no first fetch is open), `lastSyncAt`, `stoppedBy` (null, `erase`, `restore`), `trouble` (null, `refused`, `unreachable`, `limited`, `part`), `missing` (kinds: `sleep`, `hrv`, `bodyBattery`, `restingHeartRate`, `activities`), `againAt`, `running`, `hasRecords`. It never holds the key or a part of it.

### Endpoints

Host `https://personal.connectapi.garmin.com`, from the property `garmin.base-url`. The shapes are in Garmin's own API description, summed up in `docs/storms/2026-12-28-first-release-step4-garmin/research.md`.

| Kind | Request | Range | Fields read |
|---|---|---|---|
| token | `POST /personalapitoken-service/personal-api/personal-api-key/token`, header `Authorization: ApiKey <key>` | | `access_token` |
| sleep | `GET /sleep-service/sleep/dailySleepSummariesByDate?startDate&endDate` | 31 days | `calendarDate`, start and end (GMT), deep, light, REM, awake, unmeasurable and nap seconds, the overall value of `sleepScores` |
| hrv | `GET /hrv-service/hrv/daily/{from}/{to}`; 204 is "no data" | 31 days | `calendarDate`, `lastNightAvg`, `baseline.balancedLow`, `baseline.balancedUpper`, `status` |
| bodyBattery | `GET /wellness-service/wellness/bodyBattery/reports/daily?startDate&endDate` | 31 days | `date`, `bodyBatteryValuesArray` read with its descriptor list |
| restingHeartRate | `GET /usersummary-service/v2/dailysummaries?startDate&endDate` | 1 year | `calendarDate`, `includesWellnessData`, `heartRate.restingValue` |
| activities | `GET /activitylist-service/activities/search/activities?start&limit&startDate&endDate&excludeChildren=true` | pages of 100 | `activityId`, `activityType.typeKey`, start (GMT and local), duration, distance, `calories`, `bmrCalories`, average and highest heart rate, `activityTrainingLoad`, aerobic and anaerobic training effect, `trainingEffectLabel` |

### High-Level Technical Design

```mermaid
stateDiagram-v2
  [*] --> notConnected
  notConnected --> on: key accepted, with a first day
  on --> on: morning, Sync now, hourly try, first fetch
  on --> waiting: 429
  waiting --> on: the named time
  on --> refused: exchange refused
  refused --> on: new key accepted
  on --> stopped: erase of sleep and training, or a restore
  stopped --> on: started again with a first day
  on --> notConnected: key removed, or everything erased
  stopped --> notConnected: key removed, or everything erased
```

### Assumptions

- One running service: the gate and the queue live in memory, as `data`'s move queue does.
- A year takes about 60 requests. Garmin names no limit; a run waits two seconds between pieces.
- Garmin's own names of kinds (`strength_training`) are saved as they are; the words on screen belong to the second plan.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | A fifth part, and a step before an erase | `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java`, `web/tests/fixtures/erases.json` | none | 35–55 |
| U2 | Reading Garmin | `api/src/main/java/app/topend/api/wearable/domain/**`, `api/src/main/java/app/topend/api/wearable/application/port/out/WatchSource.java`, `api/src/main/java/app/topend/api/wearable/adapter/out/garmin/**`, `api/src/test/java/app/topend/api/wearable/domain/**`, `api/src/test/java/app/topend/api/wearable/adapter/out/garmin/**` | none | 50–75 |
| U3 | Days, activities and the sync's state in the database | `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java`, `docs/dbml/wearable.dbml`, `docs/architecture/workspace.dsl`, `CLOCKING.md` | U1, U2 | 50–75 |
| U4 | The sync and its addresses | `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/garmin.json` | U3 | 60–80 |
| U5 | Your data: the erase sheets, the undo question, the privacy page | `web/js/settings.js`, `web/privacy.html`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `tests/d5-erase.browser.mjs`, `tests/d8-privacy.browser.mjs` | U1 | 35–55 |
| U6 | A restore keeps the sync stopped | `deployment/topend-restore.sh`, `deployment/README.md`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java` | U1, U3 | 20–40 |
| U7 | Garmin in Settings | `web/js/garmin.js`, `web/js/settings.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/garmin.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/offline.spec.js`, `tests/d2-garmin.browser.mjs`, `tests/d8-settings.browser.mjs` | U4, U5 | 60–80 |

### U1. A fifth part, and a step before an erase

- **Goal:** `data` can export, erase and bring back sleep and training for a feature it does not know, and lets that feature stop its own work first.
- **Turns:** 35–55.
- **Requirements:** R121, R122, R127.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java`, `web/tests/fixtures/erases.json`
- **Approach:**
  1. `Part` gains `sleep`. `Live` gains `days`, how many days a store holds, with `ofDays`; the open erases answer it as `added.days`.
  2. The port `EraseSteps` and its order in `EraseService` (KTD4). `afterUndo` runs after the last record is back and before the erase is marked `undone`, so a stopped undo runs it again.
- **Files outside Placement:** `RestoreTest` builds an `EraseService` by hand; `erases.json` is KTD19's contract.
- **Patterns to follow:** `EraseServiceTest` with its stoppable ports; `Records` as a list of beans.
- **Test scenarios:**
  - `DELETE /nutrition/data/sleep?confirm=sleep` erases nothing while no feature has such records, and answers 200.
  - `beforeErase` runs for `sleep` and `all`, never for `meals`, `targets` or `care`, and it hears which part was asked.
  - A record saved while `beforeErase` runs is set aside with the others.
  - A `beforeErase` that fails: no erase is saved, no record moves, and the request answers as a failed one.
  - An erase stopped half way goes on at the next look without calling `beforeErase` again.
  - `afterUndo` runs once for a whole undo, and again when the undo stopped before its end.
  - `added` counts the days that live since the erase, for `sleep` and for `all`; the other parts answer 0.
  - An erase saved before this change is read, undone and deleted as before.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and `DataModuleTest` still finds no import of a feature in `data`.

### U2. Reading Garmin

- **Goal:** One class answers a range of days with every kind that Garmin gave, and says in the module's own words what failed.
- **Turns:** 50–75.
- **Requirements:** R37, R110, R115, R116, R118.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/wearable/domain/**`, `api/src/main/java/app/topend/api/wearable/application/port/out/WatchSource.java`, `api/src/main/java/app/topend/api/wearable/adapter/out/garmin/**`, `api/src/test/java/app/topend/api/wearable/domain/**`, `api/src/test/java/app/topend/api/wearable/adapter/out/garmin/**`
- **Approach:**
  1. `domain`: a day with its night and recovery measures, an activity, the five kinds, free of Spring, Mongo and Jackson.
  2. `WatchSource`: check a key, and read a range with a key. The answer holds each kind either as its values or as a failure, the days for which Garmin holds watch data, or one of refused, unreachable and limited until a time.
  3. The adapter does the exchange, the requests of the Endpoints table and KTD10, KTD12 to KTD15, with 10 seconds to connect and 30 to answer.
  4. A fake Garmin server for the tests, on a free local port, with invented nights and activities; U4 uses it too.
- **Patterns to follow:** `FdcClient` for a client of its own with a base address from a property.
- **Test scenarios:**
  - A whole answer for 31 days becomes days with every measure; seconds become minutes that add up to the night within a minute.
  - A night over a clock change, a nap, unmeasured minutes, a night without a score.
  - Heart rate variability with 204, without a baseline, and with a status the service does not know, which is kept as it is.
  - Body Battery readings in another order of descriptors, a reading 31 minutes away, and an empty list.
  - Activities on two pages; a page that fails makes the kind a failure and not a short list.
  - An activity without distance, heart rate or load. A session of several sports is asked for without its parts.
  - A fake answer full of names, positions, photo addresses and account names: none of these words is in the result or in the log.
  - The exchange answers 400, 401 and 403: refused. 500, a time-out and no connection: unreachable.
  - A data request with 401 exchanges once and goes on; a second 401 makes that kind a failure.
  - 429 with seconds, with a date, with a date in the past, and without the header; on the exchange and on a data request.
  - An answer that is no JSON makes its kind a failure.
  - A range that ends after the profile's today answered with 400 is asked again up to today.
  - A key with spaces around it is trimmed; one with a line break or a letter outside ASCII is refused without a request.
  - The key and the token are in no log line and in no exception's text.
- **Verification:** the tests run against the fake server only; no test names Garmin's real host.

### U3. Days, activities and the sync's state in the database

- **Goal:** Nights and activities are kept once each, are exported, erased and brought back, and an erase stops the sync before a record moves.
- **Turns:** 50–75.
- **Requirements:** R12, R37, R38, R111, R117, R121, R122, R127.
- **Dependencies:** U1, U2
- **Files:** `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java`, `docs/dbml/wearable.dbml`, `docs/architecture/workspace.dsl`, `CLOCKING.md`
- **Approach:**
  1. The three stores of KTD1 behind ports of the module; days and activities are `Records`, the state is not (KTD2, KTD3).
  2. Saving a piece merges by kind (KTD11) and removes the saved activities of its days that a whole answer no longer holds.
  3. The gate (KTD5) and the module's `EraseSteps`: `sleep` stops the sync, `all` stops it and deletes the key, `afterUndo` is KTD6.
  4. `WearableModuleTest` with `CareModuleTest`'s rules: only `wearable` knows `nutrition` and `data`, and nobody knows `wearable`.
- **Files outside Placement:** `docs/architecture/workspace.dsl` and `CLOCKING.md` point at the new module and its data model; `EveryCollectionHasAKindTest` has to save through the new stores too.
- **Patterns to follow:** `MongoUseStore` as a store that is also `Records`; `MoveQueue` for one at a time.
- **Test scenarios:**
  - The same piece saved twice gives the same documents, once each, with a newer `savedAt`.
  - A failed kind keeps its saved values and leaves the day not complete; the other kinds are new.
  - A night missing from a later answer stays; an activity missing from a whole answer goes; one missing from a failed answer stays.
  - An activity moved to another day in Garmin is on the new day only.
  - A complete day is not among the days to fetch; one marked by `afterUndo` is.
  - Covers AE3. A save that waits at the gate while the sync is stopped saves nothing.
  - Erase of `sleep`: days and activities are gone, the key is there, the sync is stopped by `erase`. Erase of `all`: the key is gone.
  - Covers AE4. Undo of `all` brings days and activities back and no key.
  - A day fetched since the erase keeps its newer values after an undo, and counts as not complete.
  - Removing the key keeps every day and activity, the first day and the time of the last sync.
  - The export holds `watchDays` and `activities`, and the key is nowhere in the zip, file names included.
  - The sync's state printed or logged shows no key.
- **Verification:** `EveryCollectionHasAKindTest` passes with `wearable_sync` as its only named exception outside `data`, and `docs/dbml/wearable.dbml` has every field the stores write.

### U4. The sync and its addresses

- **Goal:** The service fetches by itself in the morning and after a failure, on request and back to the first day, and the owner can steer it.
- **Turns:** 60–80.
- **Requirements:** R36, R38, R39, R110, R111, R112, R113, R114, R115, R116, R120, R122, R124.
- **Dependencies:** U3
- **Files:** `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/garmin.json`
- **Approach:**
  1. The run with its order of work (KTD7 to KTD9, KTD11, KTD17) and what each end writes to the state.
  2. The runner of KTD16, with the clock passed in.
  3. The addresses of the table; a problem answers its code as `CareProblems` does. A key is checked before anything is saved, and an accepted one starts a run.
  4. The zone comes from the profile through a port of the module.
- **Files outside Placement:** none; the fixture is KTD19's contract.
- **Patterns to follow:** `EraseRunner`, `ProfileOwnerZone`, `CareProblems`, `PlansController`.
- **Test scenarios:**
  - Covers AE1, AE2, AE5, each against the fake Garmin server and a real database.
  - A first fetch of a year: today and yesterday first, then backwards; stopped in the middle, the next start goes on where days are missing.
  - An earlier first day fetches the days in between and no saved day again.
  - 06:59, 07:00 and 07:01 in Europe/Berlin and in America/Los_Angeles, and on the day of a clock change: one morning sync.
  - The service was down at 07:00 and starts at 10:00: it runs at once. It starts at 06:00: it waits.
  - Last night is missing at 07:00: asked again at 08:00 to 12:00 and not at 13:00; when the night comes at 09:00 it stops asking.
  - Garmin unreachable: again after an hour, and the time of the last sync that worked stays.
  - One kind fails: `part` with that kind, the others are saved, again after an hour.
  - 429: no request before the named time, also not by Sync now, which answers 409 `limited`; the days already saved stay.
  - A refused key: no further try by itself; a new key starts the sync again.
  - A watch that sent nothing for four days: those days stay not complete and are fetched with every sync until a later day has watch data.
  - Garmin's day is one ahead of the profile's: that day is saved when it holds data.
  - Two requests at once give one run. A request during a first fetch is served before the next earlier piece.
  - Erase, removing the key and a new key while a run waits for Garmin: nothing of that run is saved afterwards.
  - A new key while the sync is stopped is saved and starts nothing; a connect with a first day starts it.
  - No profile: the runner sends nothing, the addresses answer 409 `noZone`, and removing the key works.
  - Each refused field answers 422 with its code: a last day in the past and 367 days ahead, a first day ahead and in 1999.
  - No answer of any address holds the key. Requests without the owner's sign-in get 401, without the CSRF token 403.
- **Verification:** the tests above pass, and `garmin.json` has the fields of the real answer for each state of D2.

### U5. Your data: the erase sheets, the undo question, the privacy page

- **Goal:** The owner can erase sleep and training as a part, reads what that means before it happens, and is told about newer days before an undo.
- **Turns:** 35–55.
- **Requirements:** R121, R122, R123.
- **Dependencies:** U1
- **Design: D3**
- **Files:** `web/js/settings.js`, `web/privacy.html`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `tests/d5-erase.browser.mjs`, `tests/d8-privacy.browser.mjs`
- **Approach:**
  1. The fifth part and the words of every part as `ERASE`, `eraseSheet`, `askSheet` and the "Your data" text have them in `docs/design/kit/step4/page.js`.
  2. The names of the kinds `watchDays` and `activities` in the count after an erase; `added.days` in the undo question as `undoSheet` words it, beside the plans, body data and meals for "Everything".
  3. The privacy page names Garmin as a source, what is kept of it, that the key is in the encrypted database and its backups, and that no night or activity goes to an AI provider.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks against the kit; they compare the erase sheets with step 4's drawing from now on.
- **Patterns to follow:** `PART`, `KINDS`, `erasedText` and `addedText` in `web/js/settings.js`.
- **Test scenarios:** at 375 and 1440 px in dark and light with the accessibility check:
  - `erase`: five parts, each with its own words, and the export offered first.
  - `erase-all`: the words name the key, the encrypted backups and Garmin's own copy.
  - `erase-ask`: the words of sleep and training say that the sync stops and that past targets use the planned training again.
  - `undo-ask`: one day, several days, and days together with meals and plans; without anything added there is no question.
  - After an erase the message counts days and activities.
  - The privacy page names Garmin, and its older promises still stand.
- **Verification:** the four states of D3 above are compared side by side with `docs/design/kit/step4/` at 375 and 1440 px in dark and light.

### U6. A restore keeps the sync stopped

- **Goal:** After a restore nothing is fetched from Garmin until the owner starts it, and the runbook says what happened to the key.
- **Turns:** 20–40.
- **Requirements:** R128.
- **Dependencies:** U1, U3
- **Files:** `deployment/topend-restore.sh`, `deployment/README.md`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java`
- **Approach:** One more update after the load, before the backup units start again: when `wearable_sync` holds its document, it is stopped by `restore`. The runbook's steps after a restore name the key: a removed one is back until it is removed again, a replaced one is the old one, and the sync is started in Settings.
- **Files outside Placement:** `RestoreTest` is the script's test.
- **Patterns to follow:** `new_deadlines` in the script and its test.
- **Test scenarios:**
  - A backup with a running sync: after the restore it is stopped by `restore`, with key, first day and records as in the backup.
  - A backup whose sync was already stopped by an erase stays stopped.
  - A backup from before this step, without the collection: the restore ends well and creates nothing.
  - The update fails: the script says so and does not say "restored".
  - The script's output and log hold no key.
- **Verification:** `RestoreTest` passes against a real encrypted archive.

### U7. Garmin in Settings

- **Goal:** The owner connects Garmin, sees how the sync stands, and can sync, enter a new key, go further back, start again and remove the key.
- **Turns:** 60–80.
- **Requirements:** R12, R39, R110, R111, R112, R113, R115, R116, R122.
- **Dependencies:** U4, U5
- **Design: D2**
- **Files:** `web/js/garmin.js`, `web/js/settings.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/garmin.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/offline.spec.js`, `tests/d2-garmin.browser.mjs`, `tests/d8-settings.browser.mjs`
- **Approach:**
  1. `garmin.js` draws the block and its three sheets from `keyForm`, `garminHtml`, `keySheet`, `removeSheet` and `firstSheet` of the drawing; `settings.js` mounts it above "Your data" and shares its dialog and messages with it.
  2. While `running` is true the block asks for the state again every two seconds, for as long as Settings is open. The message after connecting waits for the end of the first piece.
  3. The key leaves the field only with the request. It is not kept in the module's state, on the device or after an answer 200; after a refusal the field keeps it.
  4. After an erase, an undo and a sign-out the block reads or forgets its state, and the messages after an undo are those of `undo-yes`.
  5. A sync stopped by a restore reads "Stopped, since a backup was restored" in the same line.
- **Files outside Placement:** `web/js/garmin.js` keeps the block out of `settings.js`, which is already the largest screen; `tests/*.browser.mjs` are the side-by-side checks.
- **Patterns to follow:** the running jobs, `openDialog` and `tell` in `web/js/settings.js`; `web/tests/csp.js`.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - `connect`: three fields with their hints, the first day one year back. `connect-errors`: each error at its field, the first one focused.
  - `checking`: the button says so, a second tap sends nothing. `connect-refused` and `connect-down`: their words, and every entry is still there.
  - `connected`, `connected-first` with the day it has reached, `connected-failed`, `connected-part` with the kind by name, `connected-limited` with its time.
  - `connected-ends`: at 14 days it shows, at 15 it does not. `connected-refused`: no Sync now.
  - `new-key`: no first day is asked for. `first-day`: only an earlier day can be picked. `remove-key`: asked once, then the connect form with the last sync's time.
  - `stopped`: by an erase, by a restore, after an undo and after a new key; Start again asks for the first day.
  - Sync now ends in each of: worked, failed, `limited` and `stopped` on another device; the block shows what the service says.
  - Without a connection the block says so and keeps what was typed; after a time-out while connecting it reads the state before it says anything.
  - The key is in no storage of the browser, in no address, in no message and not in the page after it was saved.
  - The times stand in the profile's zone, not the device's.
  - Everything works under the production header of `web/tests/csp.js`.
- **Verification:** every state of D2 is compared side by side with `docs/design/kit/step4/` at 375 and 1440 px in dark and light.

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: Chrome; the owner chooses the Google account.
3. After deploy (R36, R37, R110, R113): the owner makes a key on Garmin's own page and types it into Settings with its last day and the first day; the session opens the page, never sees the key, and then watches the block until the first fetch has ended. Route: Chrome; the owner's part is the key.
4. After the first fetch (R37): the session gives a read-only Run block that prints counts only (days with each measure, days without watch data, activities with a resting part) and, for one activity, its energy, its resting part and its length; the owner compares that activity's active and total calories in Garmin Connect. Route: operator step, because `prod_read` is none.
5. On the next morning after 07:00 (R36): the session reads in Settings that the sync worked by itself. Route: Chrome.
6. After steps 4 and 5: the session writes the second plan, `2026-12-28-002-feat-sleep-training-screen-plan`, with what they showed, and starts it. Route: `nft-workflow:wave-plan`.

## Risks

| Risk | Score | Answer |
|---|---|---|
| Garmin's real answers differ from its description | P2×I2 = 4 | Unknown and missing fields are allowed everywhere (U2); step 4 shows it before anything is built on the data. |
| The key ends up in a log, an answer or the export | P1×I3 = 3 | KTD2, KTD3 and KTD15, each with a test that looks for the key. |
| A sync writes into an erase | P1×I3 = 3 | KTD4 and KTD5, tested with a run that waits for Garmin. |
| `includesWellnessData` is true for a day the watch never sent | P1×I2 = 2 | The day would close too early; step 4 counts such days, and the rule stands in one place (KTD9). |
| Garmin limits a first fetch of a year | P2×I1 = 2 | R116: it waits and goes on; every piece is saved. |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API and restore | `(cd api && ./mvnw -B verify)` | U1 to U4, U6 |
| Web app | `(cd web && npx playwright test)` | U5, U7 |
| Design | `node tests/d2-garmin.browser.mjs`, `node tests/d5-erase.browser.mjs`, and side-by-side pictures against `docs/design/kit/step4/` | U5, U7 |
| Production | the steps under `## Operator steps` | the real connection |

## Definition of Done

- Every unit's test scenarios pass in CI, and each R-line is met by a unit that cites it, but for the parts Scope Boundaries gives to the second plan.
- Every drawn state of D2, and `erase`, `erase-all`, `erase-ask` and `undo-ask` of D3, exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- No real key, night or activity stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up is gone from the diff.

## Tail

One PR from `wave/first-release-step4-garmin`, after the documents-only pull request #43 is on `main`.
