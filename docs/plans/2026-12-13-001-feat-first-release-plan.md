---
title: TopEnd First Release - Plan
type: feat
date: 2026-12-13
topic: first-release
artifact_contract: ce-unified-plan/v1
artifact_readiness: requirements-only
product_contract_source: ce-brainstorm
execution: code
---

# TopEnd First Release - Plan

## Goal Capsule

- **Objective:** Replace the owner's Claude-driven prototype routine with one installable web app, for the owner alone, covering the whole routine in seven steps that are each usable on their own.
- **Product authority:** The owner decides every open choice. This document records the decisions taken on 2026-12-12 and 2026-12-13.
- **Open blockers:** None. The prototype has no files, and no step imports anything (decisions 33 and 39).

---

## Product Contract

### Summary

TopEnd's first release is the owner's whole personal routine in one app: meals and targets, medication, supplements and care routines, Garmin sleep and training, goals, habits and dependency tracking, AI-written training and day plans, and dashboards. It is built in seven steps, daily capture first, and history starts in the app (decision 39). The release is done when all seven steps are live and pass their checks.

### Problem Frame

The owner's routine runs today as a prototype: a folder of files that only works through a Claude conversation. In the owner's words it is "just a prototype, accessible through Claude, hard to manage and centralize". There is no app to open, no single place where the data lives, and nothing that works from a phone at the moment a meal is eaten or a dose is due.

The TopEnd repository today holds one working piece: a service that turns a meal photo into a nutrition proposal and accepts the confirmed meal. It keeps nothing across a restart, has no sign-in, has no app in front of it, and has no automated checks on pull requests. Every other part of the routine exists only in the functional spec.

The market research in `docs/COMPETITIVE_ASSESSMENT.md` supports the shape: no surveyed product joins nutrition, sleep, training, habits and dependency tracking on one timeline, and leading meal-photo apps underestimate by 250 to 345 kcal per meal, so the confirm step and a measured error are the accuracy mechanism.

### Key Decisions

| # | Decision | Reason and accepted consequence |
|---|---|---|
| 1 | The first release is for the owner only. | Fastest route to daily use on real data. No sign-up and no other users. |
| 2 | The release covers the whole routine, not meals first. | The owner wants the whole prototype replaced. Accepted risk: months pass before the release is "done". |
| 3 | The routine's parts are: meals and targets; medication plans, supplement intake and care routines (skin, teeth, other); Garmin sleep and training; goals, habits and dependency tracking; training and day plans; dashboards. | The owner listed them. The prototype's files are not available yet, so finer detail is settled per step. |
| 4 | One installable web app for phone and laptop. | One codebase and no store work. Accepted: no Apple Health link and weaker offline use. |
| 5 | AI proposes meals from photos and writes training and day plans; the owner confirms. | Matches "AI proposes, the human confirms". No coach chat and no specialised coaches in this release. |
| 6 | Every record, including medication and dependency records, may be sent to Claude and OpenAI. | Plans can take everything into account. Accepted risk: the most sensitive records leave the server for a hosted AI provider. This replaces the spec's default of keeping them from hosted models. |
| 7 | Dropped on 2026-12-23 (decision 39). Was: past data is imported, each part in the step that owns it. | The prototype has no files (decision 33). |
| 8 | Garmin data comes through Garmin's official personal key, which the owner makes in Garmin Connect, synced daily. Amended 2026-12-28; before that, through the owner's unofficial sign-in. | No password on the server and a supported way in. Accepted: Training Readiness is not offered; the recovery measures stand in for it. |
| 9 | No reminders or notifications. The app shows a today list when opened. | The owner chose the simpler form. |
| 10 | Build order: foundation; meals and targets; medication, supplements and care routines; Garmin sleep and training; goals, habits and dependency tracking; training and day plans; dashboards. | Daily capture first, so the app is used from the second step on. |
| 11 | Sign-in uses Google directly and admits only the owner's Google account. | Changed on 2026-12-13 after the review, replacing sign-in through Sport Hub's sign-in server. TopEnd does not wait for Sport Hub and does not depend on it at run time. Accepted: moving to Sport Hub's sign-in later is rework. |
| 12 | The release is done when all seven steps are live and pass their checks. | The owner chose this over "the prototype is retired". |
| 13 | Three measures are kept: the measured AI error per meal, both AI providers for every AI feature, one article per step. Amended 2026-12-22 by the owner: one article per AI feature; non-AI work gets none. | They are the strategy's proof points. "One article per day" was not chosen. |
| 14 | The journal, medical records and long-term life goals stay out; the prototype's journal is not imported. Body weight is in, under goals. | Confirmed with the scope. |
| 15 | Data lives on the server and may be sent to hosted AI. | Follows from decisions 4 and 6. It replaces the spec's local-first and offline principles for this release. |
| 16 | Step 2 takes body weight, day type per weekday, goal phase and fasting windows as settings; step 5's logged weight replaces the typed one. | Review, 2026-12-13. Step 2 works without the prototype. Accepted: a typed weight can go stale (P2×I1 = 2). |
| 17 | The app opens on the newest built part until step 3, on the today list in steps 3 to 6, and from step 7 on the main view with the today list as its first block. | Review, 2026-12-13. Due items never need a tap. Accepted: status blocks could push due items down on a phone (P1×I2 = 2). |
| 18 | With no connection, a capture or mark is kept on the device and the owner resends it. | Review, 2026-12-13. Nothing is lost without bringing back offline use. Accepted: a kept capture may never be resent (P2×I1 = 2). |
| 19 | Dropped on 2026-12-22 (decision 33): there are no prototype files to read an export. Was: until step 6 is live, each built step's export is in a form the prototype can read. | Review, 2026-12-13. The prototype's plans keep seeing app data. Accepted: the prototype may not read it (P2×I2 = 4). |
| 20 | Hard rules of fixed types are checked by the app; free-text rules go to the AI as guidance, marked as not checked. | Review, 2026-12-13. Every rule can be held and the guarantee stays honest. Accepted: a free-text rule is not enforced (P2×I2 = 4). |
| 21 | If the owner's own plan edit breaks a hard rule, the app names the rule and still lets the owner confirm. | Review, 2026-12-13. The rules bind the AI; the owner decides knowingly. Accepted: warnings get clicked through (P2×I1 = 2). |
| 22 | A due item left unmarked stays "not marked", never "skipped", and earlier days can be marked. | Review, 2026-12-13. Records say only what the owner said. Accepted: old days can stay unknown (P2×I1 = 2). |
| 23 | Step 2 shows each meal's AI error and a running average; step 7 adds the view over time. | Review, 2026-12-13. The proof point is visible with the meals step. Accepted: an average over few meals misleads early (P2×I1 = 2). |
| 24 | The service stores each AI proposal, photo or typed, as an unconfirmed proposal with provider, model, time and tokens, apart from meals; confirming links the meal to it (ADR 0011 amended). | Owner, 2026-12-22. R14 and R81 need the proposal beside the meal. |
| 25 | Targets: Mifflin-St Jeor resting energy from weight, height, age and sex (asked at first login) × a daily-living factor + the day's activity energy; protein and fat in g/kg per day type; carbs the rest; goal phase ± a share of energy; editable defaults with history. | Owner, 2026-12-22: "the most reliable formula", adjusting with the day's activities. |
| 26 | Activity energy comes through a port: today the higher of the day type's planned estimate and the recording; for a complete day the recording, or the plan if nothing was recorded. | Owner, 2026-12-22; amended by the owner 2026-12-28, so that a morning walk does not take a planned workout's energy away. |
| 27 | Day types are Hard, Easy and Rest. | Owner, 2026-12-22. Step 6 reuses them. |
| 28 | A fasting window is a start (weekday and local time) and a length; a day is a fast when a window covers the whole local day. | Owner, 2026-12-22. |
| 29 | The owner waits on screen for a photo proposal; time and tokens are shown against 5,000 ms and 15,000 tokens, over shown as over; the call fails only past 60 s. | Owner, 2026-12-22. R17 and R70 amended. |
| 30 | Confirmed meals can be corrected or deleted; each change is a new version and the old ones are kept. | Owner, 2026-12-22. Settles the Deferred question on corrections for meals. |
| 31 | Screen parts the kit does not draw are built from the kit's parts, recorded as deviations and walked by the owner on production. | Owner, 2026-12-22. |
| 32 | A reduced copy of each meal photo (about 300 KB) is kept; originals are never stored. | Owner, 2026-12-22. |
| 33 | The prototype has no files: R29, AE9, R79 and decision 19 are dropped; export is one zip of JSON records plus photos. | Owner, 2026-12-22. The imports of later steps are settled when each is planned. |
| 34 | Goal phases are "Lose fat", "Get stronger" and "Stay steady". | Owner, 2026-12-22, as in the kit. |
| 35 | A typed meal goes through the same stored proposal; the AI-error average is shown apart for photo and typed meals. | Owner, 2026-12-22. |
| 36 | FR-NUT-5 in the functional spec is reworded to decision 25. | Owner, 2026-12-22. |
| 37 | Meal proposals run on Claude Sonnet 5.6 instead of Haiku 4.5. | Owner, 2026-12-23. Haiku 4.5 mixed up foods that look alike. Accepted: about 1.2 US cents a meal, twice as much. Measured for one-food photos on production: 4.6 s and 3,370 tokens; Haiku 4.5 took 3.0 s and 5,483 tokens. In development a full plate took 7.8 to 10.4 s and 8,755 to 17,012 tokens, so it can go over the top ends of R17, which the app shows as over. |
| 38 | Step 2 is accepted on production. Step 3 also makes Home and More fill a wide window and fixes the four open review findings of PR #34. | Owner, 2026-12-23. Step 3 changes Home anyway. Accepted: these flaws stay visible until step 3 is live (P1×I1 = 1). |
| 39 | No step imports anything: R40, R59, R60, R61, R72, R74 and R76 are withdrawn. | Owner, 2026-12-23. The prototype has no files. History starts in the app; a running course is entered with its real first day, and step 4 can fetch past days from Garmin itself. |
| 40 | Step 3's shape: schedules by day, weekday, interval or as needed; parts of the day with an optional clock time; one tap per routine; Today replaces Home; a change starts on a picked day. | Owner, 2026-12-23 (`docs/storms/2026-12-23-first-release-step3-care/`). |
| 41 | Step 4's shape: a tab of its own for sleep and training; the Garmin key is typed into Settings and kept in the encrypted database; earlier days that are not complete are fetched again. | Owner, 2026-12-28 (`docs/storms/2026-12-28-first-release-step4-garmin/`). |
| 41 | The database and its backups are encrypted with TopEnd's own key, before the first medication record, and each backup is also copied to Oracle storage outside the server. | Owner, 2026-12-23 (ADR 0019). Accepted: the owner's one copy of the key is in the password manager (P2×I3 = 6). |
| 42 | An erase can be undone for seven days, for every part; then the records are deleted for good. | Owner, 2026-12-23 (ADR 0020). Accepted: erased records stay on the server and in the backups for that time (P1×I2 = 2). |
| 43 | The list kept on a device for offline use lasts until the end of the next day. | Owner, 2026-12-23. Accepted: it is deleted only when the app is opened or running (P1×I2 = 2). |
| 44 | Step 5's shape: a goal is compared with a straight line; a habit counts by the week; a use starts a new run and the earlier ones stay; one weigh-in per date sets the food targets; goals and habits get a tab, dependency tracking sits under More; urges and triggers stay out. | Owner, 2026-12-30 (`docs/storms/2026-12-30-first-release-step5-goals/`). |

Decisions 24 to 37 are built; `docs/specs/topend.md` describes the result. The step 2 plan was removed when it merged (PR #25).

### Actors

- A1. The owner: the only person who uses the app; captures, confirms, plans and reads the dashboards.
- A2. The hosted AI providers (Claude and OpenAI): produce meal proposals and plans from the records they are sent.
- A3. Garmin: source of sleep and training data, reached with a key the owner makes in Garmin Connect.
- A4. Google sign-in: proves who is signing in.

### Key Flows

- F1. Meal capture
  - **Trigger:** The owner eats a meal.
  - **Actors:** A1, A2
  - **Steps:** Take a photo or type the meal; the AI proposes items, portions, calories, macros and micronutrients; the owner confirms, edits or rejects; the day's totals update against the day's targets.
  - **Outcome:** A confirmed meal is saved, with the AI proposal kept beside it.
  - **Covered by:** R13, R14, R17, R23 to R28, R70, R71, R78, R80, R81
- F2. Today list
  - **Trigger:** The owner opens the app.
  - **Actors:** A1
  - **Steps:** The app lists what is due today from medication plans, supplement plans and care routines; the owner marks each item done or skipped.
  - **Outcome:** The day's adherence is saved.
  - **Covered by:** R30 to R35, R77, R78, R82, R90 to R100
- F3. Garmin daily sync
  - **Trigger:** Once a day, and when the owner asks.
  - **Actors:** A3
  - **Steps:** The app asks Garmin with the owner's key for the days it does not have yet and for today, yesterday and every earlier day that is not complete again, and saves sleep and training records.
  - **Outcome:** Sleep and training are on the same timeline as meals and intake.
  - **Covered by:** R36 to R39, R73, R110 to R128
- F4. Goals, habits and dependency tracking
  - **Trigger:** The owner sets or reviews a goal, a habit or a dependency track, or logs a value.
  - **Actors:** A1
  - **Steps:** Define it with a measure; the app checks it from saved data where it can; the owner logs what the data cannot show.
  - **Outcome:** Each goal, habit and track shows where it stands, with the evidence.
  - **Covered by:** R41 to R47, R80, R129 to R159
- F5. Plan on request
  - **Trigger:** The owner asks for a training plan or a day plan.
  - **Actors:** A1, A2
  - **Steps:** The AI writes the plan from the saved records; the app checks it against the owner's rules; the owner confirms, edits or rejects.
  - **Outcome:** A confirmed plan, with the records and the goal behind each session named.
  - **Covered by:** R13, R18, R48 to R52, R75, R83
- F6. Dashboards
  - **Trigger:** The owner wants to know where things stand.
  - **Actors:** A1
  - **Steps:** Open the main view; drill into one area; overlay measures on one time axis.
  - **Outcome:** The owner sees whether they are on track and why.
  - **Covered by:** R53 to R58
- F7. Import: withdrawn on 2026-12-23 (decision 39).

### Requirements

Requirement numbers are stable. Requirements added by the review of 2026-12-13 carry R65 and up and sit in the section they belong to.

**Access and sign-in**

- R1. The app shall be one installable web app that works on a phone and on a laptop from one address.
- R2. When a signed-out person opens the app, the app shall send them to Google sign-in and bring them back signed in.
- R3. If the signed-in account is not the owner's, then the app shall refuse access, shall save nothing for that account, and shall offer to sign out and sign in with another account.
- R65. The app shall recognise the owner by the fixed account identifier Google issues, not by email or name. The identifier is set in the deployment's configuration, outside the repository.
- R4. The service shall refuse every request that does not carry a valid sign-in issued for TopEnd and belonging to the owner's account. The service makes this check itself, not only the app.
- R5. If Google sign-in cannot be reached, then the app shall say that sign-in is unavailable.

**Saved data**

- R6. The app shall keep every confirmed record across restarts and deploys.
- R7. The app shall save with every record its source (typed, AI proposal or Garmin), its time and who wrote it.
- R8. The owner shall be able to export all of their data in an open format at any time, from the first saved record.
- R9. The owner shall be able to erase their data, as a whole or one part at a time, from the first saved record. Erasure shall cover the database, the logs and the backups after the seven days of R105, and the app shall state that copies already sent to the AI providers are outside its reach.
- R105. When the owner erases meals, targets, medication and care, or everything, the app shall take the records off every screen and out of the export at once, and shall delete them for good after seven days, from the backups too.
- R106. While an erase is waiting, the app shall name its deletion day under "Your data", and where it asks for the body data again after targets were erased, with Undo; each erase shall be undone alone. An undo shall bring back every record of that erase and keep what was added since, with the newest value counting where only one can; if something was added since, the app shall say so and ask first. Under "Your data" the app shall also offer Delete now, which deletes for good after one more question.
- R66. Before erasing, the app shall name what will be erased, offer the export in R8, and ask the owner to confirm twice.
- R10. The app shall show times in the owner's time zone and amounts in metric units.
- R11. The repository, its test data and its articles shall hold no real personal or health data.
- R12. The sign-in secrets and the AI providers' keys shall be kept in a secret store and the Garmin key in the encrypted database; none of them shall be in a repository file, shown or logged.
- R67. The database shall require a sign-in of its own and shall be reachable only by the TopEnd service. Its data and its backups shall be encrypted at rest.
- R101. The production database shall encrypt its own files, and every backup shall be encrypted before it is written, with a key of TopEnd's own that is kept out of the database, the backups, the logs and the repository.
- R102. When the data moves to the encrypted database, the move shall compare the number of records in every collection, and the service shall accept no new records until they match. If they do not match, then the move shall go back to the old database by itself.
- R103. When a browser asks for TopEnd over plain http, topend.app shall redirect it to https, and topend.app shall accept TLS 1.2 or later only.
- R107. The service shall copy every encrypted backup to storage outside the server, shall keep the seven newest there, and shall replace those copies too when records are deleted for good. If no copy has reached that storage for two days, then the app shall say so under "Your data".
- R108. The old database and the readable backups shall stay, apart from the daily rotation, until the owner's saved key has opened an encrypted backup, seven days have passed and the owner has agreed to their deletion; if records are deleted for good before that, then the service shall delete both at once.
- R109. When a backup is restored, every waiting erase shall get a new seven days, and the owner shall be told to repeat the erases made since that backup.
- R79. Withdrawn on 2026-12-22 (decision 33).
- R68. R6 to R9, R12 and R67 shall hold from the first step that saves or sends a record. Each step shall deliver saving, source marking, export and erasure for its own records.

**AI rules**

- R13. The app shall treat every AI output as a proposal and shall save it as the owner's record only after the owner confirms or edits it.
- R14. When the service returns a meal proposal, it shall store it as an unconfirmed proposal apart from meals, and when the owner confirms, it shall link the meal to that proposal so the difference can be measured (decision 24).
- R15. Every AI feature shall work on Claude and on OpenAI, chosen by a setting.
- R16. The app may send any of the owner's records, including medication and dependency records, to the AI providers to produce proposals and plans, only under provider terms that exclude training on the data and with the shortest retention the provider offers.
- R17. Each meal-photo proposal shall record its time and tokens and show them against top ends of 5,000 ms and 15,000 tokens; a proposal over a top end is shown as over, not failed (decision 29).
- R18. Each AI plan shall name the records it was built from.
- R19. The AI shall give no diagnosis, no dosing and no treatment advice.

**Step 1: foundation**

- R20. When step 1 is live, the owner shall be able to sign in at the production address on a phone and on a laptop, install the app and see its shell.
- R21. The app's menu shall show only the parts that are built.
- R77. While step 3 is not live, the app shall open on the newest built part. From step 3 it shall open on the today list. From step 7 it shall open on the main view, with the whole today list as its first block, before any status block on a phone.
- R78. If there is no connection or the service cannot be reached when the owner captures a meal, marks an item or logs a use, then the app shall say so, keep the photo, typed text, mark or use on the device with the time it was made, and list unsent captures on the opening screen until the owner resends or discards them. With no connection the installed app shall show its shell and say there is no connection.
- R22. The live service shall answer a health check, and every pull request shall run the project's checks before merge.
- R69. Step 1 shall update `STRATEGY.md` to match decisions 1 and 13: an owner-only first release, one article per step, and the three measures as confirmed.

**Step 2: meals and targets**

- R23. When the owner submits a meal photo, the app shall return a proposal with the items, each item's portion, calories, macros and micronutrients.
- R24. When the owner types a meal in plain words, the app shall return a proposal of the same shape.
- R25. The owner shall be able to confirm a proposal, edit portions, add or remove items, or reject it.
- R26. The app shall hold daily targets for calories and macros, set from the owner's rules for body mass, day type and goal phase.
- R80. The owner shall be able to set the day type for each weekday, the goal phase and standing fasting windows. The targets of a day shall use the latest weigh-in dated on or before that day, else the earliest one, and shall show that weight and its date.
- R27. The app shall show each day's confirmed totals against that day's targets.
- R28. While a fasting window covers a day, the app shall not flag that day's empty log as a shortfall.
- R29. Withdrawn on 2026-12-22 (decision 33).
- R70. If a proposal fails, takes longer than 60 seconds or finds no food, then the app shall say so, keep the photo, and let the owner try again or type the meal instead.
- R81. The app shall show for each confirmed meal the difference between the AI proposal and the confirmed meal, and a running average with the number of meals behind it, counting only meals captured in the app.
- R84. When the owner opens the app without a profile, the app shall ask for height, birth date, sex, body weight and time zone before showing targets (decision 25).
- R85. When the owner corrects or deletes a confirmed meal, the app shall save a new version and keep the earlier ones; a deleted meal leaves totals and averages but stays saved until erased (decision 30).
- R86. The service shall keep a reduced copy of each meal photo with its proposal and never the original (decision 32).
- R87. While a day is not complete, the app shall use in its target the higher of the day type's planned activity energy and the energy recorded for the day. For a complete day the app shall use the recorded energy, or the planned energy if nothing was recorded.
- R71. A meal's time shall default to the photo's capture time, or to now for a typed meal, and the owner shall be able to change it before confirming.

**Step 3: medication, supplements and care routines**

- R30. The app shall let the owner save a plan for a medication or a supplement with its name, amount, unit, schedule, first day, optional last day, purpose and note.
- R31. The app shall let a plan carry dose steps, each an amount and the day it starts, and shall stop listing the plan after its last day.
- R32. The app shall let the owner save a care routine with a name, its steps in order, a schedule and a note.
- R33. When the owner opens the app, the app shall list everything due today from the plans and routines, grouped by Morning, Midday, Evening and Bedtime.
- R34. When the owner marks a due item done or skipped, for today or an earlier day, the app shall save the day the mark applies to and the time it was made.
- R82. While an item of yesterday is not marked, Today shall offer it under Yesterday, apart from what is due.
- R35. The app shall send no reminders and no notifications.
- R88. Where the window is wide, Today and More shall fill it as Nutrition and Settings do.
- R89. The app shall no longer show the four open review findings of PR #34: the focus and scroll lost on a lost connection during onboarding, the focus lost by buttons without an id on a reconnect, the stacked messages over the "Your data" buttons, and the overrun rounded apart from the total.
- R72. Withdrawn on 2026-12-23 (decision 39).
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
- R104. More shall show the first release step by step, and the app shall no longer have a Home screen.

**Step 4: Garmin sleep and training**

- R36. The app shall read sleep and training data from Garmin with the owner's key once a day, in the morning of the profile's time zone, and on request.
- R37. The app shall save each night with its start and end, its minutes of deep, light and REM sleep, awake and not measured, its naps, sleep score, Body Battery, heart rate variability and resting heart rate, and each activity with its kind, start, length, distance, energy, heart rate, load and training effect, as far as Garmin has them.
- R38. When a sync runs, the app shall fetch today, yesterday and every earlier day that is not complete, and replace what it saved for them. A day is complete when it was fetched after it ended, every kind of data was read for it in that fetch, and Garmin then held watch data for a later day. A day is Garmin's own calendar day, and the app shall fetch up to the latest day Garmin has begun; clock times are shown in the profile's time zone. A complete day shall be fetched again only when the owner asks for it. A repeated sync shall create no duplicates.
- R39. If a sync fails or Garmin refuses the key, then the app shall keep showing the last saved data and shall say when the last sync worked. If Garmin could not be reached, then the service shall try again after an hour.
- R40. Withdrawn on 2026-12-23 (decision 39).
- R73. The app shall show the saved nights and activities by day, with the date of the last sync that worked, on a tab of its own between Nutrition and More, with the last seven nights and any older day back to the first day fetched.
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

**Step 5: goals, habits and dependency tracking**

- R41. The owner shall be able to define a goal with a measure, a target value, a deadline and a place in the order of goals. A goal either reaches a number by its deadline or keeps a number within a margin the owner types.
- R42. The app shall show for each goal whether it is ahead, on track, at risk, off track or stalled, with the evidence, or "not enough data yet" where the saved data cannot tell.
- R43. The owner shall be able to log body weight, and a goal shall be able to use it as its measure.
- R44. The owner shall be able to define a habit as a measurable condition over a period.
- R45. Where a habit's condition can be checked from saved data, the app shall check it without the owner ticking it, and shall show "not enough data yet" where the saved data does not cover the period.
- R46. The owner shall be able to keep a dependency track as abstinence (time elapsed and milestones) or as reduction (a target per period and the trend against it).
- R47. The app shall present dependency tracking as measurement only and shall point to professional support, offering no treatment and no crisis help.
- R129. The app shall keep one weigh-in per date, let the owner correct or remove it, refuse to remove the only one left, and accept 30 to 300 kg. The weight typed at the first set-up shall count as the weigh-in of its date.
- R130. When a weigh-in for an earlier date changes food targets of past days, the app shall say so when it is saved.
- R131. A goal shall be able to use body weight; energy, protein, carbohydrate and fat per day, and the energy against its target; sleep length, bedtime, wake time, sleep score and naps; heart rate variability, resting heart rate and Body Battery on waking; training by kind as sessions, minutes, distance, energy or load; the days a plan or routine was done; or a number of its own with a name and a unit that the owner types.
- R132. The app shall compare the average of the last 14 days with the straight line from the start value to the target, averaged over the days that count; for a training goal it shall use the last 28 days, and for a typed number its latest entry against the line on that entry's date. The start value is the average on the day the goal is made, or typed by the owner where there is none. Within one margin of the line is on track, further in the wanted direction is ahead, one to two margins behind is at risk, and more than two is off track. The margin is the larger of a tenth of the whole change and the smallest useful step of the measure, in the table under Assumptions.
- R133. When a goal at least 28 days old is behind and moved in the last 28 days less than a quarter of what the line asked, the app shall call it stalled instead. The movement is the difference between the 14-day average and the 14-day average 28 days earlier. A goal that keeps a number is never ahead or stalled, and one on a typed number is never stalled.
- R134. The app shall say "not enough data yet" for a weight goal with weigh-ins on fewer than 3 of the last 14 days, for a goal on daily records with values on fewer than 7 of them, and for a typed number with no entry in the last 30 days. After the deadline the app shall say "reached" when the average is at or past the average of the line over the same days, when a kept number is within its margin, or when the last typed number is at or past the target, and "not reached" otherwise. It shall say when the target was reached early.
- R135. When the owner changes a target or a deadline, the app shall draw a new line from that day and the current value, and keep the earlier version.
- R136. The owner shall be able to change the order of goals and habits, finish or stop one, which moves it under Ended, and remove one, which takes it off every screen and keeps it saved until erased.
- R137. If a deadline is not after the start, or the target equals the start of a goal that reaches a number, then the app shall refuse it at that field.
- R138. A habit's period shall be the week from Monday to Sunday in the profile's time zone. Its condition is either something that holds on a day, wanted on 1 to 7 days a week, or a weekly total to reach.
- R139. The app shall count a week as kept once its number is reached, as missed once it can no longer be reached, and as "not enough data yet" when it ended with days unknown that could have decided it. The streak shall count kept weeks in a row; a week without enough data shall neither add to it nor break it. The week a habit is made in checks the days before it too and can be kept but not missed; weeks before it do not count. The running week shall show how far it is and how many days are left, and the last four weeks shall stay visible.
- R140. A habit that saved data cannot check shall be ticked by hand for a day, today or an earlier one, and a tick can be cleared. A day that is over without a tick shall count as not done.
- R141. Where a habit is on training and counts sessions or minutes, the owner shall be able to add a session the watch did not record, with its day and minutes. It shall count for that habit only and change no food target. If a session of that kind recorded on the same day arrives later, then the app shall show both and offer to remove the one added by hand.
- R142. If a source of a habit or goal stopped, ended or was erased, then the app shall name that reason in place of a result and count no week as missed for it.
- R143. A change to a habit's condition shall apply from a Monday the owner picks, the next one by default, and weeks before it shall keep the earlier condition.
- R144. The owner shall be able to log a use with its day and time and, where the track has a unit, its amount, for now or an earlier moment, and to change or remove it.
- R145. Where a track is one of abstinence, each use shall end the running time and start a new one. The app shall show the time since the start or the last use, the earlier runs, the longest run and the share of days without a use in the last 90. A changed or removed use shall change them all.
- R146. Milestones shall be lengths of time only: 1 day, 1 week, 30, 90 and 365 days, and lengths the owner adds. The app shall name no effect on health.
- R147. Where a track is one of reduction, the owner shall type the maximum per day or per week. The app shall show the running period against it and the average of the last four full periods against the four before, or "not enough data yet" until the track has that many full periods, and shall never suggest a maximum.
- R148. The dependency screen shall always show this text: "TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous."
- R149. The name of a track, its unit and its uses shall appear on the dependency screen only. Today, the unsent entries and messages elsewhere shall call it a private entry.
- R150. If there is no connection or the service cannot be reached when the owner logs a weight, a tick, a session, a typed number or a use, then the app shall keep it on the device with the time it was made and list it among the unsent entries until it is resent or discarded.
- R151. The app shall include weigh-ins, goals, habits and dependency tracks with every version and entry in the export. It shall erase goals and habits as one part, dependency tracking as another, and weigh-ins with the targets; each erase shall also remove that part's unsent entries from the device.
- R152. If an entry arrives for something that was erased or removed, then the service shall refuse it, and the app shall show it as not accepted, with Discard.
- R153. The service shall send no weigh-in, goal, habit or dependency record to an AI provider in step 5, and the Settings text and the privacy page shall say so for as long as that holds.
- R154. The service shall refuse an entry dated ahead of now. A change of clock or time zone shall not change the time elapsed since a use.
- R155. A goal's status, a habit's weeks and a track's runs shall follow the saved records, so a corrected meal or a night Garmin changed changes them too, and the app shall say on each goal and habit which days it counted.
- R156. The menu shall hold Today, Nutrition, Body, Goals and More, with Body in place of the name Sleep & training. Goals shall show the weight, the goals and the habits; dependency tracking shall be under More.
- R157. Today shall show the habits still to be ticked and those that run this week, let the owner log a weight, and offer a private entry once a track exists.
- R158. The owner shall be able to end a track, which moves it under Ended on the dependency screen, to start it again with the entries it had, and to remove it, which takes it off every screen and keeps it saved until erased.
- R159. When the app is opened without a connection, Today shall show the habits the owner ticks by hand, from the list it last read, under the rules of R96, and shall let the owner tick them, log a weight and log a private entry. That list shall hold neither the name nor the unit of a track. A session and a typed number can be logged without a connection only on a screen that is already open.
- R74. Withdrawn on 2026-12-23 (decision 39).

**Step 6: training and day plans**

- R48. When the owner asks, the AI shall write a training plan for the week and a day plan for today from the saved records.
- R49. The app shall hold the owner's plan rules: their priority order; hard rules of fixed types that the app checks itself, each with the owner's values (such as no two hard days in a row, rest days, a maximum of sessions per week, no session inside a time window); and free-text rules, sent to the AI as guidance and shown as not checked by the app. Each plan shall list which rules were checked and which were guidance only.
- R50. If an AI-written plan breaks one of the owner's hard rules, then the app shall not show it and shall have it written again, at most three times. While a plan is rewritten the app shall say that the plan is being written. After the third failure the app shall show no plan and shall name the rule that kept failing.
- R51. Each planned session shall say which goal it serves.
- R52. The owner shall be able to confirm, edit or reject a plan, and only a confirmed plan shall be saved as the plan.
- R83. If the owner's edit to a plan breaks a hard rule, then the app shall name the rule and still let the owner confirm, and the saved plan shall keep which rule was overridden and when.
- R75. A day plan shall schedule only the sessions it proposes and the items already in the owner's plans and routines. It shall add no substance and change no dose, and the check in R50 shall reject a plan whose medication or supplement items differ from the saved plans.
- R76. Withdrawn on 2026-12-23 (decision 39).

**Step 7: dashboards**

- R53. The main view shall show, per area, whether the owner is on track, and today's most important action.
- R54. Each area shall have its own view with its goals, trends and habits.
- R55. The owner shall be able to overlay two or more measures on one time axis.
- R56. The app shall show measured, confirmed and AI-estimated values so that they can be told apart.
- R57. The app shall show the measured AI error: the difference between proposed and confirmed meals over time.
- R58. Each goal shall have a roadmap view with its milestones and its projected landing date.

**Import**

- R59. Withdrawn on 2026-12-23 (decision 39).
- R60. Withdrawn on 2026-12-23 (decision 39).
- R61. Withdrawn on 2026-12-23 (decision 39).

**Design and building in public**

- R62. The owner shall approve a walkable design of each screen before it is built.
- R63. The app shall have a modern look of its own, not a generic dashboard look, in a dark and a light palette that follow the device's setting, both meeting WCAG 2.2 AA (owner, 2026-12-13).
- R64. Each step that ships AI work shall ship with one article tied to a tag in the repository. A step with no AI work ships no article and no tag (owner, 2026-12-22; step 1 has none).

### Acceptance Examples

- AE1. **Covers R3, R4.** Given a person with a Google account that is not the owner's, when they open TopEnd and sign in, then they see a refusal and no record exists for them, and a request sent straight to the service with that account's sign-in is refused too.
- AE2. **Covers R14, R57.** Given a photo proposal of 620 kcal that the owner edits to 800 kcal and confirms, when the owner opens the AI error view, then that meal counts as 180 kcal under.
- AE3. **Covers R15.** Given the setting is switched from Claude to OpenAI, when the owner submits a meal photo and asks for a day plan, then both work without any other change.
- AE4. **Covers R28.** Given a standing fasting window that covers a whole day with no meals logged, when the day ends, then the day shows as a fast and not as a missed target.
- AE5. **Covers R31, R33.** Given a course that halves its dose in its second week and ends after the third, when the owner opens the app in the second week, then the today list shows the halved dose, and in the fourth week it shows nothing for that course.
- AE6. **Covers R38.** Given a sync that already saved the last seven days, all complete but today and yesterday, when the sync runs again, then only today and yesterday are fetched again, no day appears twice and no complete day changes. Given an earlier day that is not complete, that day is fetched again too.
- AE7. **Covers R39.** Given Garmin refuses the key, when the owner opens the sleep view, then yesterday's saved data is shown with the date of the last sync that worked.
- AE8. **Covers R50.** Given a rule that forbids two hard days in a row, when the AI writes a week with hard sessions on two days in a row, then the owner never sees that plan and receives one that keeps the rule.
- AE9. Withdrawn on 2026-12-22 (decision 33).
- AE10. **Covers R38.** Given a sync at noon and a workout that evening, when the next sync runs, then that day shows the workout.
- AE11. **Covers R65.** Given an account that is not the owner's but carries the owner's email address, when it signs in, then it is refused.
- AE12. **Covers R50.** Given every rewrite of a plan still breaks the same rule, when the third rewrite fails, then the owner sees no plan and the name of that rule.

### Success Criteria

- All seven steps are deployed to production and each passes its checks.
- From step 2 on, the owner can do that step's part of the routine in the app without the prototype.
- Every confirmed meal captured in the app has its AI proposal beside it, and the measured error is visible from step 2, over time in step 7.
- Every AI feature has run on both providers.
- Each meal-photo proposal shows its time and tokens against 5,000 ms and 15,000 tokens (decision 29).
- One article is published per step that ships AI work.
- A later planning run can cut each step into a plan without inventing product behaviour beyond the per-step detail listed under Outstanding Questions.

### Scope Boundaries

**Deferred for later**

- Coach chat and specialised coaches.
- The journal, medical records and long-term life goals.
- Reminders and notifications.
- A native phone app and an Apple Health link.
- Other users, sign-up and anything multi-user.
- The Sport Hub data connector.
- Sign-in through Sport Hub's sign-in server.
- Official Garmin partner access, other devices, and pushing workouts to the watch.
- Supplement recommendations and background pattern detection across the timeline.
- Voice logging.

**Outside this product's identity**

- Becoming part of Sport Hub's codebase.
- A shared database with Sport Hub.
- Diagnosis, dosing or treatment advice of any kind.

### Dependencies / Assumptions

- TopEnd signs in with Google directly in this release (decision 11), so nothing in it depends on Sport Hub at run time and `docs/adr/0008-standalone-connector-to-sport-hub.md` stands as written. Step 1 records the sign-in choice in a new ADR.
- Decisions 4, 6 and 15 replace parts of `docs/FUNCTIONAL_SPEC.md` for this release: local-first storage and offline use (P1, P5, the local-first clause of NFR-1, NFR-3), keeping dependency and clinical data from hosted models by default (FR-ADD-2, NFR-2), and the phone as a separate capture surface (NFR-10). NFR-1's encryption at rest stays in force (R67). Step 1 records the amendment in the spec.
- Assumption: TopEnd runs on the Oracle machine that also hosts Sport Hub. The go-live work is an open pull request and is not merged.
- The prototype has no files (owner, 2026-12-22, decision 33), so nothing is imported (decision 39).
- Step 2's planning starts by measuring the present photo proposal on both providers against the limits in R17 (5,000 ms, 15,000 tokens), and cuts what the food database sends back if it is over.
- Garmin's key ends after a year at the latest, and Garmin names no limit on requests; without a key step 4 can only show saved data.
- `docs/adr/0007-mongodb-persistence.md` already decides the database and requires export and erasure from the first saved record.
- TopEnd has no UI kit yet. One is designed and approved before the first screen is built.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Planning**

- [Affects R23 to R58][Product] Per-step detail is settled when that step is planned: one-tap repeat of an earlier meal, logging sessions the watch does not record (taekwondo, mobility), urge and trigger logging, streak policies, which areas the main view shows.
- [Affects R6, R7][Product] Whether a correction keeps the earlier version of a record (the spec's append-only principle) in this release.
- [Affects R1][Technical] How the web app is built and served beside the service.
- [Affects R3, R4, R65][Technical] How the service checks that a Google sign-in was issued for TopEnd and carries the owner's account identifier.
- [Affects R15, R17][Technical] How both providers are exercised in the checks without spending on every run.
- [Affects all steps][Process] One plan per step, or steps grouped.

### Sources

- `STRATEGY.md`
- `docs/FUNCTIONAL_SPEC.md`
- `docs/COMPETITIVE_ASSESSMENT.md`
- `docs/adr/0007-mongodb-persistence.md`
- `docs/adr/0008-standalone-connector-to-sport-hub.md`
- `docs/dbml/nutrition.dbml`
- `docs/structurizr/workspace.dsl`
- `api/` as built on this branch
