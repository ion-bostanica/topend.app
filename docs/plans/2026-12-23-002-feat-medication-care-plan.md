---
title: Medication, supplements and care routines - Plan
type: feat
date: 2026-12-23
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-23-first-release-step3-care
execution: code
storm: docs/storms/2026-12-23-first-release-step3-care
design_manifest: docs/design/2026-12-23-first-release-step3/README.md
---

# Medication, supplements and care routines - Plan

## Goal Capsule

- **Objective:** The owner plans a medication, a supplement or a care routine once, and TopEnd then opens on what is due today, marked with one tap. An erase can be undone for seven days.
- **Means:** a `care` module beside `nutrition` (AD1), a `data` module for export and erase (AD2, AD4), and the five approved screens D1 to D5.
- **Authority:** the approved folder `docs/storms/2026-12-23-first-release-step3-care/` with its design, then this plan, then the code.
- **Stop when:** an existing export or erase test has to be changed for a reason other than AD4, or a screen cannot be built as drawn.
- **Execution profile:** one PR. The wave starts from a `main` that holds the encrypted database (pull request #38, merged as 9883cd0 and deployed green in run 51512369744 on 2026-12-24; its requirements are in `docs/specs/topend.md`), so no medication record is ever stored unencrypted.

## Product Contract

### Summary

Today becomes the first tab and the opening screen, and the Home screen goes. Plans and routines live under More. Marks work without a connection for the list the device read last. Settings gains the part "Medication and care", Undo and Delete now.

### Problem Frame

Medication, supplements and care stand in no app the owner uses, so a forgotten dose shows nowhere. An erase deletes at once today, and medication history cannot be typed in again from memory.

### Requirements

**Plans and routines**

- R30. The app shall let the owner save a plan for a medication or a supplement with its name, amount, unit, schedule, first day, optional last day, purpose and note.
- R31. The app shall let a plan carry dose steps, each an amount and the day it starts, and shall stop listing the plan after its last day.
- R32. The app shall let the owner save a care routine with a name, its steps in order, a schedule and a note.
- R90. The app shall offer these schedules: every day, chosen weekdays, every so many days, and as needed; a schedule other than as needed shall name one or more parts of the day, each with an optional clock time. The app shall count every so many days from the plan's first day, and from the day of a change that sets another number of days.
- R91. When the owner changes a plan or a routine, the app shall apply the change from the day the owner picks, today by default, and shall keep every earlier version, the name included; an item already marked shall keep the name, dose and part of the day it was marked with; a plan that has not started yet shall be changed as a whole, its first day included.
- R92. When the owner stops a plan, the app shall list it as due until its last day and then under Ended, with its marks; when the owner removes a plan, the app shall take it and its marks off every screen and keep both saved until erased.
- R93. When the owner logs a use of an as-needed plan or routine, the app shall save its day and time, and for a medication or supplement its amount and unit, and shall let the owner change or remove it; an as-needed plan shall never be due, and a routine's use shall be logged as a whole.

**Today and marks**

- R33. When the owner opens the app, the app shall list everything due today from the plans and routines, grouped by Morning, Midday, Evening and Bedtime.
- R34. When the owner marks a due item done or skipped, for today or an earlier day, the app shall save the day the mark applies to and the time it was made.
- R35. The app shall send no reminders and no notifications.
- R77. While step 3 is not live, the app shall open on the newest built part. From step 3 it shall open on the today list. From step 7 it shall open on the main view, with the whole today list as its first block, before any status block on a phone.
- R82. While an item of yesterday is not marked, Today shall offer it under Yesterday, apart from what is due.
- R94. The app shall let the owner change or clear a mark at any time and shall keep the earlier marks in the saved history; an unmarked item shall stay "not marked" and shall never count as skipped.
- R97. When the owner opens a routine, the app shall let single steps be marked, and a partly marked routine shall read as its number of steps done, such as "2 of 3 done".
- R98. Today shall show the share of the day's items marked on the ring and for each of the last seven days, and shall open any earlier day back to the first plan's start.
- R100. If the service receives a mark for a day ahead or for an item not due on that day, then the service shall refuse it, and the app shall show that mark as not accepted, with Discard.

**Without a connection**

- R78. If there is no connection or the service cannot be reached when the owner captures a meal, marks an item or logs a use, then the app shall say so, keep the photo, typed text, mark or use on the device with the time it was made, and list unsent captures on the opening screen until the owner resends or discards them. With no connection the installed app shall show its shell and say there is no connection.
- R96. If the app is opened without a connection, then the app shall show the last list it read under that list's own day, and a mark made there shall count for that day; the app shall remove the list from the device when the owner signs out, when the sign-in is found to have ended, and as soon as it is opened, brought back or still open after the end of the day that follows the list's day, before anything is shown.

**More, width and findings**

- R88. Where the window is wide, Today and More shall fill it as Nutrition and Settings do.
- R89. The app shall no longer show the four open review findings of PR #34: the focus and scroll lost on a lost connection during onboarding, the focus lost by buttons without an id on a reconnect, the stacked messages over the "Your data" buttons, and the overrun rounded apart from the total.
- R104. More shall show the first release step by step, and the app shall no longer have a Home screen.

**Export, erase and AI**

- R95. The app shall include plans, routines, their versions, marks and logged uses in the export, and shall erase them as the part "Medication and care" or with everything, together with this device's unsent marks and its stored list.
- R99. The service shall send no plan, routine, mark or logged use to an AI provider in step 3, and the Settings text shall say so for as long as that holds.
- R105. When the owner erases meals, targets, medication and care, or everything, the app shall take the records off every screen and out of the export at once, and shall delete them for good after seven days, from the backups too.
- R106. While an erase is waiting, the app shall name its deletion day under "Your data", and where it asks for the body data again after targets were erased, with Undo; each erase shall be undone alone. An undo shall bring back every record of that erase and keep what was added since, with the newest value counting where only one can; if something was added since, the app shall say so and ask first. Under "Your data" the app shall also offer Delete now, which deletes for good after one more question.
- R109. When a backup is restored, every waiting erase shall get a new seven days, and the owner shall be told to repeat the erases made since that backup.

### Scope Boundaries

- Not built: imports, reminders, on/off cycles, dose or interaction advice, stock, AI for care, trends over time.
- From step 7 the app opens on the main view (R77); this plan builds the step 3 part of that line.
- The late-copy notice of D5 is built by the encryption plan (R107).
- debt: `web/js/settings.js:329` — a second dialog beside the shared sheet — one sheet — TopEnd
- debt: `web/js/nutrition.js:107` — a copy of the unsent list in `web/js/log.js:333` — one unsent list — TopEnd
- debt: `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function four times — one helper — TopEnd

### Acceptance Examples

- AE1. **Covers R91.** Given Vitamin D of 50 µg marked done this morning, when the owner changes it to 25 µg from today, then today still reads 50 µg, tomorrow reads 25 µg and yesterday reads 50 µg.
- AE2. **Covers R94, R100.** Given a mark made at 08:00 without a connection and cleared on a laptop at 09:00, when the phone sends its mark at 10:00, then the item stays "not marked".
- AE3. **Covers R96.** Given a list read on Monday, when the app is opened without a connection on Tuesday, then it shows Monday's list and a mark counts for Monday; on Wednesday the list is gone from the device.
- AE4. **Covers R105, R106.** Given medication and care erased and Magnesium planned again, when the owner undoes the erase, then the app names Magnesium, asks first, and afterwards lists both plans.
- AE5. **Covers R91.** Given 50 µg marked on the phone at 08:00 without a connection and the plan changed to 25 µg from today on a laptop at 09:00, when the phone sends its mark at 10:00, then today reads 50 µg, done.
- AE6. **Covers R106.** Given meals erased and two meals logged since, when the owner taps Undo, then the app says that two meals were logged since and stay, and asks first.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `care` beside `nutrition`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`); FR-NUT-6 in `docs/specs/topend.md` moves to a section of its own. The encryption belongs to TopEnd's own deployment. `care` only reads the profile's time zone, which `nutrition` owns.
- **Where** — `api/src/main/java/app/topend/api/care/**`; `api/src/main/java/app/topend/api/data/**`, taken out of `nutrition` first, with the addresses `/nutrition/export` and `/nutrition/data/{part}` kept; their tests; `docs/dbml/care.dbml`; `web/js/today.js`, `web/js/care.js`, `web/js/shell.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/log.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`; `web/tests/**`. Encryption: `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/**`; the storage for the copies is TopEnd's own bucket in Oracle Cloud.
- **Reuse** — export and erase take every `Records` bean (`NutritionDataService.java:32`): extend. Erase words (`web/js/settings.js:344,392`): extend. Author from the sign-in (`TargetsController.java:46`), zone from the profile (`Profile.java:21`), append-only store (`MongoSettingsStore.java:34`), fixed-id store safe against duplicates (`MongoMealStore.java:54`): follow. Kept captures (`web/js/pending.js:32`): extend with a kind, and keep marks out of the meal lists (`web/js/log.js:472`, `web/js/nutrition.js:223`). Sheet (`web/js/shell.js:234`) and message (`web/js/settings.js:298`): share. Opening screen (`web/js/shell.js:12`): change.
- **Debt** — `web/js/settings.js:329` — a second dialog beside the shared sheet — one sheet — TopEnd
- **Debt** — `web/js/nutrition.js:107` — a copy of the unsent list in `web/js/log.js:333` — one unsent list — TopEnd
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function four times — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD1. Plans and marks keep every version, and a mark keeps what it was made for (`docs/adr/0017-plans-and-marks-keep-every-version.md`)
- AD2. Export, erase and backup replacement become a module of their own that each feature hands its records to (`docs/adr/0018-export-and-erase-are-their-own-module.md`)
- AD4. Erased records wait seven days, with undo, before they are deleted for good (`docs/adr/0020-erased-records-wait-seven-days.md`)

### Key Technical Decisions

- KTD1. The service works out what is due, so the rules stand once, in `care/domain`. The app draws the answer. It keeps only the form's own words (the sentence, what a change replaces) and lays unsent marks over the list.
- KTD2. `plan_versions` is append-only and holds a plan's versions, stops and removals. A stop is a version equal to the one in force on the last day, with that last day set and later dose steps left out. A removal is a record without fields. Which versions count is worked out from the rule of AD1's record.
- KTD3. `care_marks` and `care_uses` are append-only. The record id comes from the device and is the `_id`, so a repeated send meets the existing record and answers 200. A record names in `after` this device's previous record for the same item or use; a record named so never counts again, whenever it arrives. Of the rest the latest made time counts; with two of the same time, the one saved last.
- KTD4. The device sends `ageMs`, how long ago the mark was made. The service sets the made time to its own clock minus that, never ahead of now.
- KTD5. A mark names the `versionId` that the day's list showed for the item, and name, dose, part, time, note and steps are saved from that version: a mark sent late keeps the dose it was made for (AE5). It is accepted when the item stands on that day's list as it is now, a list that includes items already marked, so a mark can be cleared after its plan changed. A marked item shows the version of its mark, an unmarked one the version in force.
- KTD6. `care` asks for the time zone through its own outgoing port; one adapter there calls `TargetsUseCase`. Without a profile every care address answers 409 `noZone`, and the app keeps the mark.
- KTD7. An erase is one record in `erases`: part, instant, deadline, state, author. The `data` module moves the raw documents of each kind to `erased_<collection>` as `{_id: {erase, id}, doc}`, so the same id can stand in two erases. Each step writes the copy first and deletes the original after, so it can be repeated. The move goes on until no document saved before the instant is left.
- KTD8. `data` has one queue for every move, whether a request or the runner asks for it, so an erase never overlaps an undo. The runner looks at start and every minute: a stopped move goes on, a due deletion runs. A finished erase stays as a record without content (`undone` or `deleted`, id, part, times), written after the marker that replaces the backups, so a repeated request gets the true answer.
- KTD9. The addresses `GET /nutrition/export` and `DELETE /nutrition/data/{part}?confirm=` stay. The erase answer keeps `erased` and gains the fields below, so an app that is open during the deploy keeps working.
- KTD10. The three JSON files in `web/tests/fixtures/` are the contract between service and app: a service test compares its real answer's fields with them, and the browser tests answer from them.
- KTD11. No markup of the app carries a `style` attribute, although the drawing does: the service's Content-Security-Policy (`SecurityConfig.java:36`) blocks it, and the browser tests' own server sends no such header. Values that vary go through `data-v` and `applyVars` (`web/js/log.js:432`), fixed ones are classes in `kit.css`. `web/tests/csp.js` serves the page with the production header and fails on a violation.
- KTD12. `shell.js` is the only place where screens meet, and only U6 changes it. Each screen module exports `mount(el, ctx, {focus, state, opened, reload})`, `reset()` for a sign-out and `forget(part)` for an erase or an undo. `ctx` gives `api`, `SignedOut`, `TimedOut`, `say`, `toast`, `openSheet`, `closeSheet`, `go`, the unsent list, `erased(part)` and `undone(part)`; onboarding gets the same. After `erased` and `undone` every screen drops what it read. `shell.js` exports `listDropped()`, which `app.js` calls when the device's list goes.
- KTD13. "Done" after a meal leads to Nutrition, where the meal stands, as today; only the opening screen changes.

### Addresses

All under `/api`, for the signed-in owner only. The author is the session's Google `sub`, never a field of the body.

| Address | Body or query | Answer |
|---|---|---|
| `GET /care/plans` | | `today`, `zone`, `plans`: each `id`, `kind`, `name`, `purpose`, `start`, `ended`, `versions` (those that count, oldest first, each with `versionId` and `countedFrom`) |
| `POST /care/plans` | `id`, `versionId`, `version` | 201, or 200 when repeated; 422 with the field's code |
| `POST /care/plans/{id}/versions` | `versionId`, `version` with its first day `from` | 201, or 200 when repeated; 422 with the field's code, or `gone` for an unknown, removed or erased plan |
| `POST /care/plans/{id}/stop` | `versionId`, `lastDay` | as above |
| `DELETE /care/plans/{id}?versionId=` | | 204, also when repeated or unknown |
| `GET /care/days?from=&to=` | at most 31 days, none ahead | `today`, `zone`, `firstDay` (null while there is no plan), `next` (name, date; null when nothing comes), `days`: each `date`, `items` and `asNeeded` as below |
| `POST /care/marks` | `id`, `after`, `planId`, `versionId`, `date`, `part`, `state` (`done`, `skipped`, `open`), `steps`, `ageMs` | 201, or 200 when repeated; 422 `ahead`, `notDue`, `gone` |
| `POST /care/uses` | `id`, `after`, `useId`, `planId`, `versionId`, `date`, `time`, `amount`, `unit`, `removed`, `ageMs` | 201, or 200 when repeated; 422 `ahead`, `notOffered`, `gone` |
| `DELETE /nutrition/data/{part}?confirm=` | `meals`, `targets`, `care`, `all` | 200 `id`, `part`, `erasedAt`, `deleteAt`, `erased` (count per kind); 202 with the same when it goes on by itself |
| `GET /data/erases` | | open erases: `id`, `part`, `erasedAt`, `deleteAt`, `state`, `added` (`plans` by name, `bodyData`, `meals` as a count) |
| `POST /data/erases/{id}/undo` | | 200, also when it was undone before; 202 when it goes on by itself; 409 while it is being deleted; 410 when it was deleted; 404 unknown |
| `DELETE /data/erases/{id}?confirm=` | `confirm` repeats the id | 200, also when it was deleted before; 202 when it goes on by itself; 409 while it is being undone or when it was; 404 unknown |

A version holds `from`, `kind`, `name`, `purpose`, `note`, `unit`, `doses` (day, amount), `schedule` (`daily`, `days`, `every`, `need`), `weekdays`, `every`, `parts` (part, optional time), `end`, `steps` (id, text). The service sets the day from which "every so many days" is counted.

An item holds `plan`, `versionId`, `kind`, `name`, `amount`, `unit`, `part`, `parts` (how many parts the plan has that day), `time`, `note`, `steps` and `mark` (`id`, `state`, `steps`, `madeAt`; null when unmarked). An as-needed entry holds `plan`, `versionId`, `kind`, `name`, `amount`, `unit`, `steps`, `offered` or the reason why not, `lastUse` and `uses` (`useId`, `id`, `time`, `amount`, `unit`). Every `/care` address answers 409 `noZone` without a profile.

### High-Level Technical Design

```mermaid
stateDiagram-v2
  [*] --> erasing: erase confirmed, record saved
  erasing --> waiting: every record moved
  waiting --> undoing: Undo
  undoing --> undone: every record back
  waiting --> deleting: seven days, or Delete now
  deleting --> deleted: records deleted, backup marker written
```

### Assumptions

- One owner, a few dozen plans: a day's list reads all plan versions and the marks of the asked days.
- "Today" is the profile's time zone on the service's clock. The app uses the `today` of the answer, not the device's date.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | Export and erase in a module of their own | `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**` | none | 30–50 |
| U2 | Seven days to undo an erase | `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/**`, `api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/**`, `web/tests/fixtures/erases.json` | U1 | 55–80 |
| U3 | Plans, their versions and what is due | `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `docs/dbml/care.dbml`, `docs/architecture/workspace.dsl`, `CLOCKING.md`, `web/tests/fixtures/care-plans.json` | U1 | 55–80 |
| U4 | Marks, logged uses and the day’s list | `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `docs/dbml/care.dbml`, `web/tests/fixtures/care-days.json` | U3 | 55–80 |
| U5 | Restore that keeps the seven days | `deployment/topend-restore.sh`, `deployment/README.md`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java` | U2 | 30–50 |
| U6 | The shell: Today first, More with the release | `web/js/shell.js`, `web/js/settings.js`, `web/js/today.js`, `web/js/care.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/csp.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/log.spec.js`, `web/tests/nutrition.spec.js`, `web/tests/settings.spec.js`, `web/tests/privacy.spec.js` | none | 60–80 |
| U7 | What the device keeps, and the meal screens | `web/js/pending.js`, `web/js/app.js`, `web/js/log.js`, `web/js/nutrition.js`, `web/tests/device.spec.js`, `web/tests/signin.spec.js`, `web/tests/log.spec.js`, `web/tests/nutrition.spec.js` | U6 | 45–70 |
| U8 | Today | `web/js/today.js`, `web/tests/today.spec.js` | U4, U6, U7 | 60–80 |
| U9 | Plans and care with its forms | `web/js/care.js`, `web/tests/care.spec.js` | U3, U6 | 60–80 |
| U10 | Your data: erase, undo, delete now | `web/js/settings.js`, `web/js/onboarding.js`, `web/tests/settings.spec.js`, `web/tests/privacy.spec.js`, `web/tests/erase.spec.js` | U2, U6, U7 | 45–70 |

U1 and U2 share `api/src/main/java/app/topend/api/data/**` and nutrition's stores; U3 and U4 share `api/src/main/java/app/topend/api/care/**`; U6 leaves stubs of `web/js/today.js` and `web/js/care.js` for U8 and U9, moves the message box out of `web/js/settings.js` before U10, and moves the tab clicks in `web/tests/log.spec.js`, `web/tests/nutrition.spec.js`, `web/tests/settings.spec.js` and `web/tests/privacy.spec.js` before U7 and U10. Each pair is serialised by its dependency.

### U1. Export and erase in a module of their own

- **Goal:** Export and erase work as today, from a module any feature can hand its records to.
- **Turns:** 30–50.
- **Requirements:** R95, R105.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`
- **Approach:**
  1. Move `NutritionDataService`, its port, `BackupEraser`, `MarkerBackupEraser` and the controller to `data`, with their tests. Only package and class names change; run the tests green before anything else.
  2. Then settle the contract for the later units: `Records` names its `Part`, its `Kind`s and what is live now, in words the undo question needs. A `Kind` also names its Mongo collection and the rule for its saved time; for a meal that is `changedAt`, or `createdAt` while it is null. `Part` gains `care`.
- **Execution note:** The moved tests are the safety net. Commit the pure move before the contract grows.
- **Patterns to follow:** ADR 0010 for the package layout; `nutrition`'s stores as `Records`.
- **Test scenarios:**
  - Every existing export and erase test passes after the move, with no assertion changed.
  - `DELETE /nutrition/data/care?confirm=care` erases nothing while no feature has care records, and answers 200.
  - With one record saved through every use case, each collection in the database belongs to exactly one kind, or is one of `data`'s own; an extra collection makes the test fail and names it.
  - `nutrition` no longer holds a class that writes the zip or the backup marker, and `data` imports nothing from `nutrition`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green after the move alone and at the end.

### U2. Seven days to undo an erase

- **Goal:** An erase takes records away at once, can be undone alone for seven days, and then deletes them everywhere.
- **Turns:** 55–80.
- **Requirements:** R95, R105, R106.
- **Dependencies:** U1
- **Files:** `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/**`, `api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/**`, `web/tests/fixtures/erases.json`
- **Approach:**
  1. Erase saves its record, moves what was saved before its instant (KTD7) and answers when the move is done. The backups are not touched.
  2. A meal confirmation in flight during an erase must not bring its proposal back: the proposal store changes a proposal only where it still exists (`MongoProposalStore.java:28`).
  3. Undo copies back. A document whose id is live again keeps the later saved time. Profile and settings need no rule: the newest version counts already.
  4. Delete now and the deadline share one path: check the marker folder, delete the erase's documents, write the marker, set the erase to `deleted`.
  5. The queue and the runner in `data` do KTD8. An erase that fails keeps its state and is tried again; the log names part and count only.
- **Execution note:** Write the interrupted cases first: stop after the copy, after half the deletes, and before the marker.
- **Test scenarios:**
  - After an erase of each part, its lists, totals and export are empty and the other parts are unchanged; no backup marker is written.
  - Undo brings back every document byte for byte, photos included, and keeps a record added since.
  - A meal live again under the same id keeps the later version after undo.
  - Body data saved after an erase of targets still counts after undo, and the earlier version is in the history.
  - The same meal id in two waiting erases: each undo brings back its own copy, and nothing live is lost.
  - An erase requested while an undo runs starts after it, and both end complete.
  - A meal confirmed while meals are being erased leaves no proposal behind from before the erase.
  - A meal changed after the erase's instant is not moved.
  - Meals erased, then everything: undoing the second leaves the meals erased, and undoing the first brings them back.
  - A record saved after the erase's instant stays when a stopped move goes on.
  - Stopped at each step of erasing, undoing and deleting, the next run finishes it with no document lost or doubled.
  - A deadline that passed while the service was down is handled at start; one second before the deadline nothing is deleted.
  - While an undo runs, a due deletion of the same erase does nothing, and Delete now answers 409.
  - Delete now with an unwritable marker folder deletes nothing and stays `waiting`; a repeated request after success answers 200.
  - Undo after a deletion answers 410, Delete now after an undo 409, and an unknown id 404; none of them changes a record.
  - Covers AE6. `added` names live plans and body data, counts the meals logged since, and is empty when nothing was added since.
  - Requests without the owner's sign-in get 401, without the CSRF token 403.
- **Verification:** the tests above pass against a real database, and `erases.json` has the fields of the real answer.

### U3. Plans, their versions and what is due

- **Goal:** Plans and routines can be saved, changed from a day, stopped and removed, and the service knows what is due.
- **Turns:** 55–80.
- **Requirements:** R30, R31, R32, R90, R91, R92, R95.
- **Dependencies:** U1
- **Files:** `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `docs/dbml/care.dbml`, `docs/architecture/workspace.dsl`, `CLOCKING.md`, `web/tests/fixtures/care-plans.json`
- **Approach:**
  1. `care/domain` holds the version, the schedule and the rule which versions count (KTD2), free of Spring and Mongo.
  2. The store, the use case and the plan addresses of the table. Every limit of the drawn form is checked here too: a name of 1 to 80 characters, an amount above 0, 2 to 90 days, at least one part of the day, dose steps inside the plan, a change not before the first day.
  3. The store is a `Records` of part `care`, with the names of the live plans.
  4. `care.dbml` draws the three collections; `CLOCKING.md` adds it to `domain_model`, and the C4 model names the two modules.
- **Files outside Placement:** `docs/architecture/workspace.dsl` and `CLOCKING.md` point at the new module and its data model; the fixture is KTD10's contract.
- **Patterns to follow:** `MongoSettingsStore` (append-only), `MongoMealStore.create` (repeated id), `TargetsController` (author); the rules `version`, `due`, `doseOn`, `replaced`, `countedFrom` and `validate` in `docs/design/kit/step3/`.
- **Test scenarios:**
  - Each schedule over a month: every day, Wednesday and Saturday, every 3 days across a month's end and a clock change, and as needed, which is never due.
  - Every 3 days keeps its days after a change of dose, and counts from the change after a change to every 4.
  - Dose steps: the day before, on and after a step; the last day is due, the day after is not.
  - Covers AE1. The day before a change keeps the old version, name included.
  - A change replaces a planned change that has not started and every version from its day on; the replaced ones stay saved.
  - A plan that has not started is changed as a whole, with an earlier and a later first day.
  - A stop today, on a later day, and before a planned change; the plan is under ended the day after.
  - A removed plan is in no answer except the export.
  - A plan with a real first day in the past is due on the days since then.
  - A version or a stop for an unknown, removed or erased plan answers 422 `gone`.
  - Each refused field answers 422 with its own code and saves nothing; a name of 81 characters, an amount of 0 and an unknown unit are among them.
  - A repeated `versionId` saves nothing new; two versions sent at once are both saved.
  - The export holds every version with author and saved time.
- **Verification:** the domain tests agree with the rules of `docs/design/kit/step3/data.js` on every invented plan there, for 60 days.

### U4. Marks, logged uses and the day’s list

- **Goal:** One answer gives a day as it was planned and marked, and marks and uses are saved safely, also late or twice.
- **Turns:** 55–80.
- **Requirements:** R33, R34, R82, R93, R94, R95, R97, R98, R99, R100.
- **Dependencies:** U3
- **Files:** `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `docs/dbml/care.dbml`, `web/tests/fixtures/care-days.json`
- **Approach:** Marks and uses follow KTD3 to KTD5. A mark stores the name, dose, part, time, note and steps it was made for, and the state of each step. The day's list joins what is due with what is marked, in the order of the parts and then of the plans. Nothing in `care` depends on an AI class.
- **Patterns to follow:** `itemsOn`, `asMarked` and `needHtml` in `docs/design/kit/step3/`; the day query of `NutritionController`.
- **Test scenarios:**
  - A day lists its items by part, with times, notes and marks; a day without anything due has an empty list and `next` names the coming one, also when it is a plan that starts later.
  - Covers AE1. A marked item keeps its name, dose and part after a change on the same day, also when it is no longer due.
  - Covers AE2. An older mark that arrives later does not count; the same id sent twice is saved once.
  - A device's first mark that arrives after its second, with a later made time, does not count; the same for a use.
  - Covers AE5. A mark sent after a change of dose keeps the dose of the version it names; a version of another plan answers 422 `gone`.
  - Every collection of `care` belongs to exactly one kind, checked after one record was saved through every use case.
  - Without a plan `firstDay` is null; with plans of which none is due again `next` is null.
  - A mark can be changed and cleared; every state stays in the export, and a cleared one is not skipped.
  - Two of three steps done, one skipped, and all steps by one mark on the whole routine.
  - A mark for tomorrow answers 422 `ahead`; for a day the plan is not due, before its first day or after its last, `notDue`; for a removed, erased or unknown plan, `gone`.
  - Late in the evening and just after midnight in a zone far from UTC, today is the owner's day.
  - `ageMs` below 0 counts as now; one of three days ago gives that time.
  - A use is logged, changed and removed; its unit stays when the plan's unit changes; a time ahead of now is refused; an ended as-needed plan shows its uses and takes no new one.
  - A range of 32 days or one that ends tomorrow answers 400; without a profile every address answers 409 `noZone`.
  - No class of `care` depends on `nutrition`'s AI packages or an AI client.
- **Verification:** the tests above pass, and `care-days.json` has the fields of the real answer.

### U5. Restore that keeps the seven days

- **Goal:** A restored backup never deletes an erase the owner could still undo.
- **Turns:** 30–50.
- **Requirements:** R109.
- **Dependencies:** U2
- **Files:** `deployment/topend-restore.sh`, `deployment/README.md`, `api/src/test/java/app/topend/api/deployment/RestoreTest.java`
- **Approach:**
  1. `topend-restore.sh` takes the name of an encrypted archive and refuses while the service runs. It stops the backup timer and the unit that watches for erase markers, waits for their services, and holds the encryption plan's lock until the end. Otherwise a marker left by a failed upload would replace every backup with a half-loaded database.
  2. It decrypts and reads the whole archive once before it drops anything, then drops the database and loads the archive.
  3. Every erase in `erasing`, `waiting` or `deleting` gets a deadline seven days from now; `deleting` becomes `waiting`.
  4. It starts the backup units again only after a complete load. After a failed one they and the service stay stopped, and the script says so.
  5. The runbook's restore section calls it and has the owner repeat the erases made since that backup.
- **Patterns to follow:** the container test and scripts of the encryption plan (`DatabaseMoveTest`, `topend-prove-key.sh`).
- **Test scenarios:**
  - A backup with one erase due tomorrow and one whose deadline has passed: after the restore both have seven days, and the service deletes neither at its start.
  - An erase caught in the middle of its move finishes it and has seven days too; one that was being undone goes on being undone.
  - A marker that lies there during the restore replaces no backup until the load is complete.
  - A load that fails after the drop leaves every backup in place and the backup units stopped.
  - A record saved after the backup is gone after the restore.
  - A wrong key or a cut archive leaves the present database as it was.
  - The script refuses while the service runs, and prints no record and no key.
- **Verification:** `RestoreTest` passes with real containers, and the runbook's restore section names the repeat of later erases.

### U6. The shell: Today first, More with the release

- **Goal:** TopEnd opens on Today, More shows the release, and both fill a wide window.
- **Turns:** 45–70.
- **Requirements:** R77, R78, R88, R89, R104.
- **Dependencies:** none
- **Design: D5**
- **Files:** `web/js/shell.js`, `web/js/settings.js`, `web/js/today.js`, `web/js/care.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/csp.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/log.spec.js`, `web/tests/nutrition.spec.js`, `web/tests/settings.spec.js`, `web/tests/privacy.spec.js`
- **Approach:**
  1. `shell.js`: the tabs are Today, Nutrition and More; Today is the opening screen; the Home view and its ring go. `care` and the form stand under More. Today and More join the wide views.
  2. More as drawn in state `more`, with the counts from `GET /care/plans`; without an answer the band stands without its count. Settings' band names "your data".
  3. All styles of `docs/design/kit/step3/care.css` go into `kit.css` here, so no later unit touches it. Fixed values of the drawing's `style` attributes become classes (KTD11). The message box moves from `settings.js` into the shell and leaves room for two stacked messages.
  4. A reconnect during onboarding keeps focus and scroll, as the other views do.
  5. `today.js` and `care.js` start as a heading each, are listed in `sw.js`, and get the contract of KTD12.
  6. The existing tests that click Home or expect Nutrition first follow the new shell; nothing else in them changes.
- **Test scenarios:**
  - A signed-in owner lands on Today; the tab bar has Today, Nutrition, + and More, and no Home.
  - State `more` at 375 and 1440 px: steps 1 to 3 Live, step 4 Next, the others Ahead, and the two bands with their counts.
  - With no connection the shell, its line and Today open from the installed app.
  - At 1440 px Today and More are as wide as Nutrition.
  - R89: a lost connection in the middle of onboarding keeps the field's focus and the scroll position; two stacked messages leave the "Your data" buttons fully visible at 375 and 1440 px.
  - Signing out, the account sheet and logging a meal work from Today; Done after a meal shows it under Nutrition.
  - After a sign-out no screen module still holds what it read; after an erase and an undo every screen reads again.
  - Served with the production header, every view draws without a violation, bars and circles filled.
- **Verification:** `more` is compared side by side with `docs/design/kit/step3/` at 375 and 1440 px in dark and light, and passes the accessibility check there.

### U7. What the device keeps, and the meal screens

- **Goal:** Marks, uses and the last list wait on the device as long as they may, and never mix with meals.
- **Turns:** 45–70.
- **Requirements:** R78, R89, R95, R96.
- **Dependencies:** U6
- **Files:** `web/js/pending.js`, `web/js/app.js`, `web/js/log.js`, `web/js/nutrition.js`, `web/tests/device.spec.js`, `web/tests/signin.spec.js`, `web/tests/log.spec.js`, `web/tests/nutrition.spec.js`
- **Approach:**
  1. `pending.js`: a capture gains the kinds `mark` and `use` with what the server held before; one line per item or use, and none when the state is back where it was. A line that was sent and got no answer is never dropped that way: the service may hold it, so the new state is sent too. Each line keeps the id for `after` (KTD3). `list` takes the kinds wanted; the meal screens ask for meals only. A refused one keeps its reason. All marks and uses can be dropped at once.
  2. A second store holds one list with its day and owner time zone. Reading it deletes it first when the day after its own has ended.
  3. `app.js` drops that list on sign-out, on any 401, and at start, on return and by a timer when it is due, before anything is drawn. It then calls the shell's `listDropped()`.
  4. R89 in the meal screens: a button without an id keeps the focus through a reconnect, and the time over the budget is worked out from the rounded total.
- **Test scenarios:**
  - An installed app with meals waiting from the old version still lists them after the upgrade.
  - A mark, a use and a meal wait together: Log and Nutrition list only the meal.
  - Marking and unmarking without a connection leaves no line; a second change of one item leaves one line.
  - Done sent without an answer and then undone leaves a line that sends "not marked".
  - Covers AE3. The list is there on the next day and gone on the day after, on opening, on return from the background, and while the app stays open over midnight.
  - The list is gone after signing out and after a 401; waiting marks stay.
  - With device storage off, a mark waits until the app closes, and no list is kept.
  - R89: focus stays on "Send typed meal" through a reconnect; a run of 5,150 ms against 5.0 s reads 5.2 s and 0.2 s over.
- **Verification:** the device, sign-in, log and nutrition tests pass.

### U8. Today

- **Goal:** The owner sees what is due and marks it with one tap, for any day, with or without a connection.
- **Turns:** 60–80.
- **Requirements:** R33, R34, R35, R78, R82, R93, R94, R96, R97, R98, R100.
- **Dependencies:** U4, U6, U7
- **Design: D1**
- **Files:** `web/js/today.js`, `web/tests/today.spec.js`
- **Approach:** Build `today.js` from the drawing's Today, fed by `GET /care/days` for the last seven days in one request; an older day is asked for alone. A mark shows at once and is sent in the background; without an answer it waits on the device. The marks of one item are sent one after another, each with the id of the one before. The list read last is stored for its own day. Unsent meals stand in the same list and send through the log screen as today. No notification permission is ever asked for.
- **Patterns to follow:** `page.js` in `docs/design/kit/step3/` (`itemRow`, `partsHtml`, `ringHtml`, `daysHtml`, `needHtml`, `unsentHtml`, `foldDone`, the focus rules of `render`); loading and reload in `nutrition.js`.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - `today`: items by part, the share on the ring, yesterday's open items apart, as needed, seven days.
  - `morning`: nothing marked yet. `done`: every part folded, "All marked".
  - `routine`: opened, two of three steps done; the whole routine marks all steps, and undo clears them.
  - `earlier` and `older`: another day by its bar and by the date field; a mark there is saved for that day and shows when it was made; no day before the first plan and none ahead can be chosen.
  - `need` and `need-change`: a use is logged, changed and removed; a time ahead shows its error.
  - `offline`: a mark waits with "Kept on this device", other days are off, and it is sent from the list on reconnect.
  - `offline-old`: yesterday's list under its own day, and a mark counts for that day. `offline-none`: no list on this device.
  - `unsent`: Send, Send all and Discard; Discard shows what the server holds. `refused`: the reason and only Discard.
  - `nothing-due` with the next item, also for a plan that starts later; `empty`; `loading`; `failed` with Load again.
  - A second tap while a mark is being sent ends in the last state, also when the first send runs out of time and reaches the service later.
  - The list removed at midnight leaves the open screen too.
  - Served with the production header (`web/tests/csp.js`), the ring, the bars and the part-filled circles show their values. A 409 `noZone` leaves the mark under Not sent yet.
  - A mark announces its new state, and the focus stays on the item.
- **Verification:** every state of D1 is compared side by side with `docs/design/kit/step3/` at 375 and 1440 px in dark and light.

### U9. Plans and care with its forms

- **Goal:** The owner adds, changes, stops and removes plans and routines without help.
- **Turns:** 60–80.
- **Requirements:** R30, R31, R32, R90, R91, R92.
- **Dependencies:** U3, U6
- **Design: D2, D3, D4**
- **Files:** `web/js/care.js`, `web/tests/care.spec.js`
- **Approach:** Build `care.js` from the drawing's list, sheets and forms, with ids made on the device before the first send, so a repeated save is harmless. What was entered stays through a failed save, a redraw and a lost connection. Errors stand at their fields as drawn; a 422 of the service is shown at its field too. Every day in a form or sheet starts from the answer's `today`.
- **Patterns to follow:** `careHtml`, `formHtml`, `sentence`, `HINT`, `validate`, `stopSheet` and `removeSheet` in `docs/design/kit/step3/page.js`; the fields' drafts in `settings.js`.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - D2 `care`, `care-ended`, `care-empty`, `care-loading`, `care-failed`, `care-offline`: groups, a planned change, coming dose steps, ended plans.
  - D2 `stop`: today or the first day stands in the field; the plan moves to Ended after its last day. `remove`: asked first, then off the list. `saved`: the message names the day.
  - D3 `plan-new`, `plan-days`, `plan-every`, `plan-course`, `plan-need`: each saves the version it shows, and the sentence says it in words.
  - D3 `plan-change`: the day of the change, what it replaces, and the versions; a plan that has not started shows its first day instead.
  - D3 `plan-errors`: every message at its field, the first field in focus. `plan-saving`: a second click sends nothing. `plan-failed`: the entries stay, and saving again works.
  - D4 `routine-new`, `routine-change`, `routine-errors`: steps added, moved up and removed keep their ids and the focus.
  - A name with markup in it is shown as text everywhere.
  - Served with the production header (`web/tests/csp.js`), no state causes a violation.
- **Verification:** every state of D2, D3 and D4 is compared side by side with `docs/design/kit/step3/` at 375 and 1440 px in dark and light.

### U10. Your data: erase, undo, delete now

- **Goal:** The owner erases by part, sees until when it can be undone, and undoes it or deletes for good.
- **Turns:** 45–70.
- **Requirements:** R95, R99, R105, R106.
- **Dependencies:** U2, U6, U7
- **Design: D5**
- **Files:** `web/js/settings.js`, `web/js/onboarding.js`, `web/tests/settings.spec.js`, `web/tests/privacy.spec.js`, `web/tests/erase.spec.js`
- **Approach:**
  1. `settings.js`: the fourth part, the new words, the waiting list from `GET /data/erases`, the undo question when `added` is not empty, and Delete now with its question. For "Everything" the undo question names plans, body data and meals alike. The number of meals is one sentence more than the drawing has (Deviations in the manifest). After any answer other than 200 the list is read again, and the message says what that list shows.
  2. An erase of medication and care, or of everything, drops this device's waiting marks and its stored list at once; a waiting meal stays.
  3. `onboarding.js` shows the message of state `again` above the setup while an erase of targets or everything waits. Undo there leads back to Today.
  4. The words under "Your data" say that medication and care are not sent to the AI providers.
- **Patterns to follow:** `eraseSheet`, `eraseAsk`, `waitHtml`, `undoSheet`, `nowSheet` and `againHtml` in `docs/design/kit/step3/page.js`; the messages and running jobs in `settings.js`.
- **Test scenarios:** one per drawn state, each at 375 and 1440 px in dark and light with the accessibility check:
  - `data` and `erase`: four parts, each with its own words, and the export offered first.
  - `erase-ask` and `erased`: the time it can be undone until, in the owner's zone, and the counts.
  - `waiting`: two erases with their own times. `undone`: one comes back alone, and the message names what is still erased.
  - Covers AE4, AE6. `undo-ask`: named plans, body data, meals logged since, and all together; without anything added there is no question.
  - `erase-now`: asked once more, then gone from the list. `erase-stuck`: an undo or a deletion that goes on by itself says so and offers nothing.
  - `again`: after erasing targets the message stands above the setup, and Undo opens Today.
  - After erasing medication and care, waiting marks and the stored list are gone and a waiting meal is still there.
  - A failed erase says so and leaves the list as the service reports it; one that goes on by itself says that.
  - An erase undone on another device: Delete now says it was undone and deletes nothing.
  - After an undo Today, Plans and Nutrition show the records without a reload.
  - The words of `web/tests/privacy.spec.js` that promise a deletion at once now name the seven days.
- **Verification:** every state of D5 except `more` and `copy-late` is compared side by side with `docs/design/kit/step3/` at 375 and 1440 px in dark and light.

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: browser; the owner chooses the Google account.
3. After deploy: the session walks Today, a plan, a routine, an as-needed use, a change, a stop, an erase of medication and care with its undo, and the export, with an invented plan that it removes at the end. It does not use Delete now and leaves no erase waiting, because a final deletion also removes the old database kept by the encryption plan. Route: Chrome.
4. After deploy: the owner uses Today on the phone and accepts step 3, or says what is missing. Route: the question tool.
5. After acceptance: the session sets S3 to Done in `docs/roadmap/first-release/ledger.md` by a documents-only PR. Route: `gh` CLI.

## Risks

| Risk | Score | Answer |
|---|---|---|
| The move of the export code breaks the live export or erase | P1×I3 = 3 | U1 moves with its tests unchanged, in a commit of its own. |
| A fault in moving records loses some during an erase or undo | P1×I3 = 3 | KTD7 copies before it deletes, KTD8 runs one move at a time, and U2 tests a stop at every step. |
| The app's idea of an answer drifts from the service's | P2×I2 = 4 | KTD10's shared files, checked from both sides. |
| A wrong day around midnight or a clock change | P2×I2 = 4 | One place works out the day (KTD1), with tests in two zones. |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API and restore | `(cd api && ./mvnw -B verify)` | U1 to U5 |
| Web app | `(cd web && npx playwright test)` | U6 to U10 |
| Design | side-by-side pictures of every state of D1 to D5 against `docs/design/kit/step3/` | U6, U8, U9, U10 |
| Production | the steps under `## Operator steps` | the whole flow |

## Definition of Done

- Every unit's test scenarios pass in CI, and each R-line is met by a unit that cites it.
- Every drawn state of D1 to D5 except `copy-late` exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- No real health data stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up, and the Home screen's code, is gone from the diff.

## Tail

One PR from `wave/first-release-step3-routines`, merged after the encryption plan's PR is merged and its deploy is green.
