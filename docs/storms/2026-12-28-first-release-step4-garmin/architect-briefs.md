# Architect pass, step 4 Garmin (2026-12-28)

Read-only architect subagent; no Garmin host was contacted. Working notes for the storm, no decision yet.

## Asked to the owner

1. **Source** (decision 8, R36, R37): A official key only, HRV status, Body Battery, sleep score and resting heart rate instead of readiness (recommended, 2); B official key plus an own readiness score (4); C official key plus the unofficial sign-in for readiness (6); D unofficial sign-in only (9).
2. **Where the key is kept** (R12): A GitHub secret written by the deploy to a protected file (recommended, 2); B typed into Settings, in the encrypted database (3); C file placed on the server by hand (4). A missing key must not block a deploy; the one-day token stays in memory. The compose file warns that podman-compose exposes environment values to other accounts, hence a file.
3. **How a workout changes the day's calories** (decision 26, R87): A today the higher of plan and recording, afterwards the recording, or the plan if nothing was recorded (recommended, 2); B the recording replaces at once (6); C as A, a finished day without a recording counts zero (4); D the watch's active calories for the whole day (6).
4. **Days the watch sends late** (R38, AE6): A today, yesterday and every earlier incomplete day (recommended, 2); B always the last seven days (4); C only today and yesterday (6). A day is complete when it was fetched after it ended and Garmin then held watch data for a later day.

## One defensible option

- Activity calories: total minus Garmin's resting part; the engine already counts resting energy for 24 hours.
- Multisport: parent activities only, or the legs count twice.
- Day boundary: Garmin's own calendar day; clock times in the profile's zone (R10).
- First sync: the owner picks the first day, one year suggested.
- Stored: chosen fields only. Raw answers carry GPS positions, place names, owner names and photo links.
- Versions: one record per day and per activity, replaced, source `garmin`, with the fetch time.
- Record ids: the date and Garmin's activity id.
- Erase: a fifth part "Sleep and training", which also holds the sync's start day; erasing stops syncing until started again.
- Module: its own, `wearable`; Garmin in one out-adapter (ADR 0010). Only `wearable` depends on `nutrition`; the plan-or-recording rule stays in nutrition.
- AI: no Garmin record goes to an AI provider in step 4.
- Client: Java inside the service.

## Failure cases to become requirements

1. One kind of data fails: keep that kind's saved data, save the others, do not count the sync as worked.
2. A complete answer lacks a saved activity: remove it.
3. No sleep for a night already saved: keep the saved night.
4. 401 on the token: ask for a new one once.
5. Key refused: say a new key is needed, apart from "Garmin could not be reached".
6. 429: stop, keep what is complete, continue no earlier than Garmin allows.
7. Restart: run today's sync if it has not worked; a stopped first sync continues from its last complete range.
8. Two at once: join the running one.
9. Erase during a sync: that sync saves nothing more.
10. Before the erase: say that past targets return to planned energy and that Garmin keeps its copy.
11. No profile: no sync.
12. The privacy page names Garmin as a source.

## Parts

New: `api/.../wearable/`, `WearableModuleTest`, a fake Garmin server with invented data, `docs/dbml/wearable.dbml`, ADR 0021, a sleep and training screen.
Changed: nutrition's activity port, `PlannedActivityEnergy`, `TargetsService` (takes one `ActivityEnergyPort`), `DataUseCase.Part`, `Records.Live`, `EraseService`, `EveryCollectionHasAKindTest`, `DataModuleTest`, `CareModuleTest`, `application.yaml`, `docker-compose.prod.yml`, `deploy.yml` (owner's yes), `deployment/README.md`, `web/js/{settings,shell,nutrition,app}.js`, `web/sw.js`, `web/privacy.html`, the spec and the plan.
Unchanged: the `TargetEngine` formula, care, security, backup, erase and restore scripts, `database.yml`, encryption.

## Not verified

- Whether the owner's account can create a key, and whether Garmin answers the server's address.
- Rate limits, history depth, the HRV and VO2 max range per call.
- That activity `calories` includes the resting part: compare one real activity first.
- How a day without a watch sync looks.
- Whether this watch fills training load, HRV and Body Battery.
- That the api container (user `nobody`) can read the key file.
