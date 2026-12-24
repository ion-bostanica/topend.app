---
answer: Build
reason:
approved_by: Ion Bostanica
approved_on: 2026-12-23
approval_digest: sha256:82bcd83b8828c4c7e3e1df5e9b78e4182643f2b00ec21e2b038d30c51cb38d61
state: closed
design_manifest: docs/design/2026-12-23-first-release-step3/README.md
---
# Storm: First release step 3, medication, supplements and care routines

## Product

The owner plans a medication, a supplement or a care routine once. TopEnd then opens on Today, which lists what is due by part of the day; one tap marks it done, Skip marks it skipped. Earlier days can be marked too. Left out: imports, reminders, on/off cycles, dose or interaction advice, stock, AI and trends. Sources: `product.mmd`, `product-failures.mmd`.

## Architecture

The API gets a care module for plans, marks and the day's list, beside nutrition. Export and erase move out of nutrition into a module of their own; an erase can be undone for seven days before the records are deleted. Plans and marks keep every version; a mark keeps the dose it was made for. The database becomes Percona's MongoDB build, which encrypts its files, and every backup is encrypted and also copied to Oracle storage outside the server. Source: `architecture.mmd`.

## Design

Five screens in the UI kit's round "Step 3": Today, Plans and care, the plan form, the routine form, and More with the erase sheet, in 50 states. All work with invented data in dark and light, at phone and desktop width. Today is the first tab; the ring shows how much of the day is marked. Sources: the round's own files, copied into the design folder.

## Requirements

- R30. The app shall let the owner save a plan for a medication or a supplement with its name, amount, unit, schedule, first day, optional last day, purpose and note.
- R31. The app shall let a plan carry dose steps, each an amount and the day it starts, and shall stop listing the plan after its last day.
- R32. The app shall let the owner save a care routine with a name, its steps in order, a schedule and a note.
- R33. When the owner opens the app, the app shall list everything due today from the plans and routines, grouped by Morning, Midday, Evening and Bedtime.
- R34. When the owner marks a due item done or skipped, for today or an earlier day, the app shall save the day the mark applies to and the time it was made.
- R35. The app shall send no reminders and no notifications.
- R77. While step 3 is not live, the app shall open on the newest built part. From step 3 it shall open on the today list. From step 7 it shall open on the main view, with the whole today list as its first block, before any status block on a phone.
- R78. If there is no connection or the service cannot be reached when the owner captures a meal, marks an item or logs a use, then the app shall say so, keep the photo, typed text, mark or use on the device with the time it was made, and list unsent captures on the opening screen until the owner resends or discards them. With no connection the installed app shall show its shell and say there is no connection.
- R82. While an item of yesterday is not marked, Today shall offer it under Yesterday, apart from what is due.
- R88. Where the window is wide, Today and More shall fill it as Nutrition and Settings do.
- R89. The app shall no longer show the four open review findings of PR #34: the focus and scroll lost on a lost connection during onboarding, the focus lost by buttons without an id on a reconnect, the stacked messages over the "Your data" buttons, and the overrun rounded apart from the total.
- R90. The app shall offer these schedules: every day, chosen weekdays, every so many days, and as needed; a schedule other than as needed shall name one or more parts of the day, each with an optional clock time. The app shall count every so many days from the plan's first day, and from the day of a change that sets another number of days.
- R91. When the owner changes a plan or a routine, the app shall apply the change from the day the owner picks, today by default, and shall keep every earlier version, the name included; an item already marked shall keep the name, dose and part of the day it was marked with; a plan that has not started yet shall be changed as a whole, its first day included.
- R92. When the owner stops a plan, the app shall list it as due until its last day and then under Ended, with its marks; when the owner removes a plan, the app shall take it and its marks off every screen and keep both saved until erased.
- R93. When the owner logs a use of an as-needed plan or routine, the app shall save its day and time, and for a medication or supplement its amount and unit, and shall let the owner change or remove it; an as-needed plan shall never be due, and a routine's use shall be logged as a whole.
- R94. The app shall let the owner change or clear a mark at any time and shall keep the earlier marks in the saved history; an unmarked item shall stay "not marked" and shall never count as skipped.
- R95. The app shall include plans, routines, their versions, marks and logged uses in the export, and shall erase them as the part "Medication and care" or with everything, together with this device's unsent marks and its stored list.
- R96. If the app is opened without a connection, then the app shall show the last list it read under that list's own day, and a mark made there shall count for that day; the app shall remove the list from the device when the owner signs out, when the sign-in is found to have ended, and as soon as it is opened, brought back or still open after the end of the day that follows the list's day, before anything is shown.
- R97. When the owner opens a routine, the app shall let single steps be marked, and a partly marked routine shall read as its number of steps done, such as "2 of 3 done".
- R98. Today shall show the share of the day's items marked on the ring and for each of the last seven days, and shall open any earlier day back to the first plan's start.
- R99. The service shall send no plan, routine, mark or logged use to an AI provider in step 3, and the Settings text shall say so for as long as that holds.
- R100. If the service receives a mark for a day ahead or for an item not due on that day, then the service shall refuse it, and the app shall show that mark as not accepted, with Discard.
- R101. The production database shall encrypt its own files, and every backup shall be encrypted before it is written, with a key of TopEnd's own that is kept out of the database, the backups, the logs and the repository.
- R102. When the data moves to the encrypted database, the move shall compare the number of records in every collection, and the service shall accept no new records until they match. If they do not match, then the move shall go back to the old database by itself.
- R103. When a browser asks for TopEnd over plain http, topend.app shall redirect it to https, and topend.app shall accept TLS 1.2 or later only.
- R104. More shall show the first release step by step, and the app shall no longer have a Home screen.
- R105. When the owner erases meals, targets, medication and care, or everything, the app shall take the records off every screen and out of the export at once, and shall delete them for good after seven days, from the backups too.
- R106. While an erase is waiting, the app shall name its deletion day under "Your data", and where it asks for the body data again after targets were erased, with Undo; each erase shall be undone alone. An undo shall bring back every record of that erase and keep what was added since, with the newest value counting where only one can; if something was added since, the app shall say so and ask first. Under "Your data" the app shall also offer Delete now, which deletes for good after one more question.
- R107. The service shall copy every encrypted backup to storage outside the server, shall keep the seven newest there, and shall replace those copies too when records are deleted for good. If no copy has reached that storage for two days, then the app shall say so under "Your data".
- R108. The old database and the readable backups shall stay, apart from the daily rotation, until the owner's saved key has opened an encrypted backup, seven days have passed and the owner has agreed to their deletion; if records are deleted for good before that, then the service shall delete both at once.
- R109. When a backup is restored, every waiting erase shall get a new seven days, and the owner shall be told to repeat the erases made since that backup.

## Architecture decisions

- AD1. Plans and marks keep every version, and a mark keeps what it was made for (`docs/adr/0017-plans-and-marks-keep-every-version.md`)
- AD2. Export, erase and backup replacement become a module of their own that each feature hands its records to (`docs/adr/0018-export-and-erase-are-their-own-module.md`)
- AD3. The database and its backups are encrypted with a key of TopEnd's own, before the first medication record is saved, and each backup is also copied off the server (`docs/adr/0019-the-database-and-its-backups-are-encrypted.md`)
- AD4. Erased records wait seven days, with undo, before they are deleted for good (`docs/adr/0020-erased-records-wait-seven-days.md`)

## Parts

- care module in the API: new
- data module in the API (export, erase, backups): new
- nutrition module in the API: changed
- Today screen: new
- Plans and care screen with its forms: new
- More and Settings: changed
- Unsent list on the device: changed
- Database (Percona's MongoDB build, encrypted): changed
- Backups (encrypted): changed
- Oracle storage for the backup copies: new
- Erased records set aside for seven days, in the encrypted database: new
- Encryption key in the deploy environment: new
- Cloudflare settings of topend.app (https only, TLS 1.2 or later): changed
- Sign-in, AI calls, food search: unchanged

## Screens

- D1. Today (`D1-375-dark.png`)
- D2. Plans and care (`D2-375-dark.png`)
- D3. Plan form (`D3-375-dark.png`)
- D4. Routine form (`D4-375-dark.png`)
- D5. More, export and erase (`D5-375-dark.png`)

## Warnings

- Cannot be undone: seven days after an erase, or at once with Delete now, the records are deleted for good, from every backup too.
- Cannot be undone: the old database folder and the readable backups are deleted once your saved key has opened an encrypted backup and seven days have passed. You are asked before that. If you delete records for good earlier, both go at once.
- Data loss: if every copy of the encryption key is lost (the server's, GitHub's and the one in your password manager), every record and backup is lost.
- Data loss: the backup copies are in the same Oracle account as the server, so losing that account loses both.
- Data on the device: the last list, with medication names, stays on the phone or laptop until TopEnd is opened after the end of the next day, or until sign-out. Unsent marks stay until sent or discarded. Anyone who can use the unlocked device can read them. After an erase, a device without a connection still shows its last list until then.
- Access: the encryption key also sits in GitHub's production secrets and on the server, on the same disk as the database. A copy of that whole disk holds both.
- Access: a new Oracle access key lets the server list, read, write and delete backup copies in one storage bucket, and nothing else.
- Cost: the Oracle storage for the copies is expected to be free at this size; this is not checked yet, and you are asked first if it is not.
- Changed rule: every import planned for steps 3 to 6 is dropped (R40, R59, R60, R61, R72, R74 and R76 are withdrawn). History starts in the app; a running course is entered with its real first day.
- Changed rule: the live export and erase code moves to a module of its own (amends the decision on one module per feature). Its addresses stay the same.
- Changed rule: an erase of meals or targets, live today, no longer deletes at once. The records stay on the server and in the backups for up to seven days, and the export leaves them out until you undo.
- Changed rule: one key protects all records, instead of a separate one for medication and dependency records (amends the decision on encryption at rest).
- Larger than asked: the encryption is a delivery of its own, before medication goes live, with an outage of some minutes while the data moves.
- Assumed: a mark can be changed or cleared again later.
- Assumed: days ahead cannot be marked; any past day since the plan began can.
- Assumed: a removed plan disappears from the screens with its marks; both stay saved until erased.
- Assumed: a new change replaces a planned change that has not started and every version from the picked day on, and the form names them. The replaced versions stay saved until erased.
- Assumed: an item already marked keeps its name, dose and part of the day when the plan changes on that day.
- Assumed: when two devices mark the same item, the mark made last counts.
- Assumed: a dose unit belongs to the dated version and to each logged use, so a new unit leaves earlier days as they were.
- Assumed: erasing medication and care also removes marks this device has not sent yet, and an undo does not bring them back; a meal not sent yet stays.
- Assumed: the seven days to undo hold for every part, not only for medication and care.
- Assumed: after an undo, body data entered since keeps counting, and a medication entered again since is listed twice until one is stopped or removed. The app says so before the undo.
- Assumed: while no body data is saved, a mark from another device stays under Not sent yet, because the time zone is missing.
- Assumed: after "Erase targets" TopEnd asks for the body data again before it opens Today, because the time zone is part of it. Plans and marks stay.
- Not included: imports; reminders; on/off cycles; dose, interaction or treatment advice; stock and refills; AI; trends over time (step 7).
- Not included: protection against someone who controls the running server.
- Not checked: whether Oracle keeps older copies of the server's disk; the runbook sets up none.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `care` beside `nutrition`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`); FR-NUT-6 in `docs/specs/topend.md` moves to a section of its own. The encryption belongs to TopEnd's own deployment. `care` only reads the profile's time zone, which `nutrition` owns.
- **Where** — `api/src/main/java/app/topend/api/care/**`; `api/src/main/java/app/topend/api/data/**`, taken out of `nutrition` first, with the addresses `/nutrition/export` and `/nutrition/data/{part}` kept; their tests; `docs/dbml/care.dbml`; `web/js/today.js`, `web/js/care.js`, `web/js/shell.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/log.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`; `web/tests/**`. Encryption: `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/**`; the storage for the copies is TopEnd's own bucket in Oracle Cloud.
- **Reuse** — export and erase take every `Records` bean (`NutritionDataService.java:32`): extend. Erase words (`web/js/settings.js:344,392`): extend. Author from the sign-in (`TargetsController.java:46`), zone from the profile (`Profile.java:21`), append-only store (`MongoSettingsStore.java:34`), fixed-id store safe against duplicates (`MongoMealStore.java:54`): follow. Kept captures (`web/js/pending.js:32`): extend with a kind, and keep marks out of the meal lists (`web/js/log.js:472`, `web/js/nutrition.js:223`). Sheet (`web/js/shell.js:234`) and message (`web/js/settings.js:298`): share. Opening screen (`web/js/shell.js:12`): change.
- **Debt** — `web/js/settings.js:329` — a second dialog beside the shared sheet — one sheet — TopEnd
- **Debt** — `web/js/nutrition.js:107` — a copy of the unsent list in `web/js/log.js:333` — one unsent list — TopEnd
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function four times — one helper — TopEnd
- **Verdict** — `placed`

## Later

None.

## Answers

- 2026-12-23, Change: "Lets ru  trough risks take decision to reduce". Then, one question each: backup copy "Separate Oracle storage"; key copies "Password manager only"; device list "Until the next day ends"; erase "Seven days to undo".
- 2026-12-23 — Build — "Build (after: "Lets ru trough risks take decision to reduce")"

## Plans

| Plan | IDs | State |
|---|---|---|
| `docs/plans/2026-12-23-001-feat-encrypted-database-plan.md` | R101, R102, R103, R107, R108, AD3, D5 | shipped |
| `docs/plans/2026-12-23-002-feat-medication-care-plan.md` | R30, R31, R32, R33, R34, R35, R77, R78, R82, R88, R89, R90, R91, R92, R93, R94, R95, R96, R97, R98, R99, R100, R104, R105, R106, R109, AD1, AD2, AD4, D1, D2, D3, D4, D5 | shipped |

## Permanent documents

- Functional spec: [docs/specs/topend.md](../../specs/topend.md)
- AD1: [docs/adr/0017-plans-and-marks-keep-every-version.md](../../adr/0017-plans-and-marks-keep-every-version.md)
- AD2: [docs/adr/0018-export-and-erase-are-their-own-module.md](../../adr/0018-export-and-erase-are-their-own-module.md)
- AD3: [docs/adr/0019-the-database-and-its-backups-are-encrypted.md](../../adr/0019-the-database-and-its-backups-are-encrypted.md)
- AD4: [docs/adr/0020-erased-records-wait-seven-days.md](../../adr/0020-erased-records-wait-seven-days.md)
- Designs: [docs/design/2026-12-23-first-release-step3/README.md](../../design/2026-12-23-first-release-step3/README.md)
