---
answer: Build
reason:
approved_by: Ion Bostanica
approved_on: 2026-12-28
approval_digest: sha256:2866ee687e469befab08f9630fb23c3939308da52432a88bddbfc8bd9e302eb4
state: closed
design_manifest: docs/design/2026-12-28-first-release-step4/README.md
---
# Storm: First release step 4, sleep and training from Garmin

## Product

The owner makes a key in Garmin Connect and enters it once. TopEnd then fetches each night, its recovery measures and every activity in the morning and on request, back to a day the owner picks, and shows them by day. A recorded workout raises today's calorie target when it beats the plan. Left out: Training Readiness, a minute-by-minute night, places, trends, typing in by hand, AI, reminders. Sources: `product.mmd`, `product-failures.mmd`.

## Architecture

The API gets a wearable module for nights, activities, the key and the sync, beside nutrition and care. It alone talks to Garmin and hands nutrition one figure, the energy recorded on a day; nutrition decides whether plan or recording counts. The key and the records lie in the encrypted database and its backups. Export and erase take the new records in; the key stays out of the export. Source: `architecture.mmd`.

## Design

A new tab, Sleep & training: the night as a filled level under the length of the night, four recovery measures, the activities and what counts in the target. Settings gets a Garmin block. Nutrition gets one line, More and the erase sheet a small change each. 47 states work with invented data in dark and light, at phone and desktop width. Sources: the round's own files in `docs/design/kit/step4/`.

## Requirements

- R12. The sign-in secrets and the AI providers' keys shall be kept in a secret store and the Garmin key in the encrypted database; none of them shall be in a repository file, shown or logged.
- R36. The app shall read sleep and training data from Garmin with the owner's key once a day, in the morning of the profile's time zone, and on request.
- R37. The app shall save each night with its start and end, its minutes of deep, light and REM sleep, awake and not measured, its naps, sleep score, Body Battery, heart rate variability and resting heart rate, and each activity with its kind, start, length, distance, energy, heart rate, load and training effect, as far as Garmin has them.
- R38. When a sync runs, the app shall fetch today, yesterday and every earlier day that is not complete, and replace what it saved for them. A day is complete when it was fetched after it ended, every kind of data was read for it in that fetch, and Garmin then held watch data for a later day. A day is Garmin's own calendar day, and the app shall fetch up to the latest day Garmin has begun; clock times are shown in the profile's time zone. A complete day shall be fetched again only when the owner asks for it. A repeated sync shall create no duplicates.
- R39. If a sync fails or Garmin refuses the key, then the app shall keep showing the last saved data and shall say when the last sync worked. If Garmin could not be reached, then the service shall try again after an hour.
- R73. The app shall show the saved nights and activities by day, with the date of the last sync that worked, on a tab of its own between Nutrition and More, with the last seven nights and any older day back to the first day fetched.
- R87. While a day is not complete, the app shall use in its target the higher of the day type's planned activity energy and the energy recorded for the day. For a complete day the app shall use the recorded energy, or the planned energy if nothing was recorded.
- R110. When the owner enters a Garmin key with its last day and the first day to fetch, the app shall check the key with Garmin and save it only if Garmin accepts it. If not, then the app shall say whether Garmin refused the key or could not be reached, and shall keep what was entered in the fields.
- R111. The service shall never send the saved key to the browser, to the export or to a log. When the owner removes the key, the service shall delete it at once and stop the sync, the saved nights and activities shall stay, and Sleep and training shall say that Garmin is not connected.
- R112. From fourteen days before the key's last day, the app shall name that day on Sleep and training and in Settings and offer to enter a new key. If Garmin refuses the key, then the app shall say that a new key is needed, apart from the message that Garmin could not be reached.
- R113. When Garmin is connected, the service shall fetch today and yesterday first and then earlier days back to the first day, on its own and also after a restart, and the app shall show how far it has come. When the owner sets an earlier first day, the service shall fetch the days in between.
- R114. If last night is not in the morning's sync, then the service shall ask again every hour until noon.
- R115. If one kind of data cannot be read, then the service shall save the others, keep what it has of that kind, say which kind is missing, not count the sync as one that worked, and try again after an hour.
- R116. If Garmin answers that there were too many requests, then the service shall stop, keep every day it has completed, go on no earlier than the time Garmin names, or after an hour if it names none, and the app shall name that time.
- R117. When a complete answer for a day no longer holds an activity saved for it, the service shall remove that activity. If a saved night is missing from a later answer, then the service shall keep it.
- R118. The service shall save none of Garmin's positions, place names, activity names, photos or account names; an activity shall go by its kind.
- R119. The service shall save an activity's energy without its resting part, once a real activity has shown that Garmin's figure contains it, and shall count a session of several sports once.
- R120. If a sync is asked for while one runs, then it shall join the running one if that still has to fetch the days asked for; otherwise those days shall be fetched next, before any earlier day of a first fetch. If the service was down at the time of the daily sync, then it shall run it at its next start.
- R121. The app shall include nights and activities in the export, and shall erase them as the part "Sleep and training" or with everything. Before that erase the app shall say that the sync stops, that past targets return to the planned energy and that Garmin keeps its own copy. Erasing everything shall also delete the Garmin key at once, and an undo shall not bring it back; the app shall say that encrypted backups keep it, normally for seven days.
- R122. When sleep and training are erased, the sync shall stop until the owner starts it again with a first day, also after an undo or a new key, and Sleep and training shall say that it is stopped. A sync that runs at that moment shall save nothing more. If days were fetched again before an undo, then the app shall say so first and the newer record of a day shall stay. After such an undo those days shall count as not complete, so that the next sync compares them with Garmin again.
- R123. The service shall send no night, recovery measure or activity to an AI provider in step 4; the Settings text shall say so for as long as that holds, and the privacy page shall name Garmin as a source.
- R124. While no profile is saved, the service shall not sync.
- R125. When the owner asks to fetch an earlier day again, the service shall replace that day with what Garmin holds then.
- R126. Nutrition and Sleep and training shall name the training energy in a day's target and whether it is planned or recorded.
- R127. When an erase is asked for, the service shall save that the sync is stopped, and for "Everything" delete the key, before the first record is set aside.
- R128. When a backup has been restored, the service shall keep the sync stopped until the owner starts it, and the restore steps in the runbook shall name the Garmin key.

AE6, which covers R38, becomes: given a sync that already saved the last seven days, all complete but today and yesterday, when the sync runs again, then only today and yesterday are fetched again, no day appears twice and no complete day changes. Given an earlier day that is not complete, that day is fetched again too.

## Architecture decisions

- AD1. Garmin is read with its official key, which the owner types into Settings and which lies in the encrypted database (`docs/adr/0021-garmin-is-read-with-its-official-key.md`)
- AD2. A wearable module of its own records nights and activities, and nutrition decides whether plan or recording counts (`docs/adr/0022-recorded-training-counts-in-the-days-target.md`)

## Parts

- wearable module in the API (nights, activities, key, sync): new
- Sleep and training screen: new
- Garmin personal API as a source: new
- nutrition module in the API: changed
- data module in the API (a fifth part, the undo question, a step each feature gets before an erase sets records aside): changed
- Settings, Nutrition, More and the tab bar: changed
- Privacy page: changed
- Encrypted database and its backups: changed, by the new records only
- Restore script and its runbook: changed, the sync stays stopped after a restore
- Care, sign-in, AI calls, food search, deploy and backup scripts: unchanged

## Screens

- D1. Sleep and training (`D1-375-dark.png`)
- D2. Garmin in Settings (`D2-375-dark.png`)
- D3. Nutrition, More and the erase sheet (`D3-375-dark.png`)

## Warnings

- Cannot be undone: removing the key deletes it at once. A new one can be made in Garmin Connect at any time.
- Cannot be undone: a night or an activity is replaced by Garmin's newer value; the earlier value is not kept. An activity deleted in Garmin also goes here for the days still fetched.
- Data: TopEnd starts holding a year or more of sleep and heart data. It lies in the encrypted database, its backups and the backup copies.
- Access: the Garmin key opens the owner's Garmin data to anyone who has it. It lies in the encrypted database and in the seven newest encrypted backups, normally seven days; the encryption key is on the same server.
- Access: the key ends after a year at the latest. Until a new one is entered nothing new arrives.
- Access: Garmin may end the old key as soon as a new one is made (a third party's report, not checked). The app tells the owner to enter the new one straight away.
- Cost: none is known. Garmin names no price and no limit on requests.
- New outside service: Garmin's personal API. The server sends it the key and dates, nothing from TopEnd's records.
- Changed rule: the recovery measures stand in for Training Readiness, which the official key does not offer (amends decision 8, R37).
- Changed rule: a recorded activity no longer replaces the planned energy at once (amends decision 26, R87).
- Changed rule: earlier days that are not complete are fetched again, not only today and yesterday (amends R38).
- Changed rule: a restored backup brings a removed key back; the sync stays stopped until the owner starts it.
- Changed rule: the Garmin key is in the database, not in the secret store (amends R12).
- Changed: calorie targets of past days change where the watch recorded training, back to the first day fetched.
- Has to wait: nothing can be tried with real data before the owner has made a key and typed it in. So the connection is deployed first, and the rest is built on what Garmin then answers.
- Assumed: a night and a workout belong to Garmin's calendar day. On a trip to another time zone they can fall on another day than the meals.
- Assumed: the sync starts at 07:00 in the profile's time zone.
- Assumed: if last night is missing then, TopEnd asks again every hour until noon.
- Assumed: activities are shown by kind, because Garmin's own names carry places.
- Assumed: the line on the seven nights stands at 8 hours for everyone; it is no advice and cannot be set.
- Assumed: a warning about the key's end shows from fourteen days before it, on screen only.
- Assumed: erasing everything also deletes the key; erasing sleep and training alone keeps it.
- Not included: Training Readiness, a minute-by-minute night, routes and places, trends over time, entering a night or workout by hand, any use by the AI, reminders.
- Not checked: whether the owner's Garmin account can make a key, and whether Garmin answers this server.
- Not checked: how far back Garmin answers, and how many requests it allows.
- Not checked: that Garmin's calories contain the resting part. One real activity is compared before it is taken off.
- Not checked: that Garmin's mark for "watch data was uploaded" is missing on a day the watch has not sent. The first real key shows it; a day closes only on that mark.
- Not checked: which of the measures this watch records. A missing one is named as missing.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `wearable` beside `nutrition` and `care`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). SPEC-04 and SPEC-05 in `docs/specs/topend.md` get what is built. Only `wearable` depends on `nutrition`.
- **Where** — `api/src/main/java/app/topend/api/wearable/**` and its tests; `api/src/main/java/app/topend/api/nutrition/**` (activity port, targets); `api/src/main/java/app/topend/api/data/**` (the part, the undo question, the step before an erase); `deployment/topend-restore.sh`, `deployment/README.md`; `docs/dbml/wearable.dbml`; `web/js/sleep.js`, `web/js/settings.js`, `web/js/shell.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`; `web/tests/**`.
- **Reuse** — every `Records` bean is exported and erased (`Records.java`): follow. An undo already keeps the newer of two records with one id (`MongoErasedRecords.java:81`): follow. Zone from the profile (`ProfileOwnerZone.java`): follow. Activity port (`PlannedActivityEnergy.java`): extend. Minute runner (`EraseRunner.java`): follow. Part list and erase words (`web/js/settings.js:385`): extend. Tabs and live steps (`web/js/shell.js:11`): extend. Level, week and bands (`web/js/log.js`): share. Outside call with its own web client (`FdcClient.java`): follow.
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function several times — one helper — TopEnd
- **Verdict** — `placed`

## Later

None.

## Answers

- 2026-12-28, the six questions before the drawing: `answers.md`.
- 2026-12-28, the result: Build.
- 2026-12-28 — Build — "Build"
- 2026-12-28 — design (D2), while planning — the Sync line after a restore reads "Stopped, since a backup was restored" — "Name the restore"

## Plans

| Plan | IDs | State |
|---|---|---|
| `docs/plans/2026-12-28-001-feat-garmin-connection-plan.md` | R12, R36, R37, R38, R39, R110, R111, R112, R113, R114, R115, R116, R117, R118, R120, R121, R122, R123, R124, R127, R128, AD1, AD2, D2, D3 | shipped |
| `docs/plans/2026-12-28-002-feat-sleep-training-screen-plan.md` | R39, R73, R87, R111, R112, R113, R116, R119, R122, R125, R126, AD2, D1, D3 | shipped |

## Permanent documents

- Functional spec: [docs/specs/topend.md](../../specs/topend.md)
- AD1: [docs/adr/0021-garmin-is-read-with-its-official-key.md](../../adr/0021-garmin-is-read-with-its-official-key.md)
- AD2: [docs/adr/0022-recorded-training-counts-in-the-days-target.md](../../adr/0022-recorded-training-counts-in-the-days-target.md)
- Designs: [docs/design/2026-12-28-first-release-step4/README.md](../../design/2026-12-28-first-release-step4/README.md)
