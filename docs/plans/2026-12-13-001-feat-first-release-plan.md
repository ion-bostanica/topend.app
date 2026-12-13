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
- **Open blockers:** (1) Sport Hub's sign-in server must be live before TopEnd can go live. (2) The owner supplies the prototype's files before the meals step is planned. Neither blocks planning step 1.

---

## Product Contract

### Summary

TopEnd's first release is the owner's whole personal routine in one app: meals and targets, medication, supplements and care routines, Garmin sleep and training, goals, habits and dependency tracking, AI-written training and day plans, and dashboards. It is built in seven steps, daily capture first, and each step imports its part of the prototype's history. The release is done when all seven steps are live and pass their checks.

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
| 7 | Past data is imported, each part in the step that owns it. | Trends start real and the prototype can be retired. Needs the old files at hand. |
| 8 | Garmin data comes through the owner's own Garmin sign-in, synced daily. | No partner agreement needed. Accepted: unofficial, it can break without notice. |
| 9 | No reminders or notifications. The app shows a today list when opened. | The owner chose the simpler form. |
| 10 | Build order: foundation; meals and targets; medication, supplements and care routines; Garmin sleep and training; goals, habits and dependency tracking; training and day plans; dashboards. | Daily capture first, so the app is used from the second step on. |
| 11 | Sign-in goes through Sport Hub's sign-in server, on the same machine, with Google sign-in. | One sign-in server to run. Accepted: TopEnd cannot be opened while that server is down, and TopEnd goes live only after Sport Hub's foundation. |
| 12 | The release is done when all seven steps are live and pass their checks. | The owner chose this over "the prototype is retired". |
| 13 | Three measures are kept: the measured AI error per meal, both AI providers for every AI feature, one article per step. | They are the strategy's proof points. "One article per day" was not chosen. |
| 14 | The journal, medical records and long-term life goals stay out; the prototype's journal is not imported. Body weight is in, under goals. | Confirmed with the scope. |
| 15 | Data lives on the server and may be sent to hosted AI. | Follows from decisions 4, 6 and 11. It replaces the spec's local-first and offline principles for this release. |

### Actors

- A1. The owner: the only person who uses the app; captures, confirms, plans and reads the dashboards.
- A2. The hosted AI providers (Claude and OpenAI): produce meal proposals and plans from the records they are sent.
- A3. Garmin: source of sleep and training data, reached with the owner's own account.
- A4. Sport Hub's sign-in server: proves who is signing in.

### Key Flows

- F1. Meal capture
  - **Trigger:** The owner eats a meal.
  - **Actors:** A1, A2
  - **Steps:** Take a photo or type the meal; the AI proposes items, portions, calories, macros and micronutrients; the owner confirms, edits or rejects; the day's totals update against the day's targets.
  - **Outcome:** A confirmed meal is saved, with the AI proposal kept beside it.
  - **Covered by:** R13, R14, R17, R23 to R28
- F2. Today list
  - **Trigger:** The owner opens the app.
  - **Actors:** A1
  - **Steps:** The app lists what is due today from medication plans, supplement plans and care routines; the owner marks each item done or skipped.
  - **Outcome:** The day's adherence is saved.
  - **Covered by:** R30 to R35
- F3. Garmin daily sync
  - **Trigger:** Once a day, and when the owner asks.
  - **Actors:** A3
  - **Steps:** The app signs in to Garmin as the owner, fetches the days it does not have yet, and saves sleep and training records.
  - **Outcome:** Sleep and training are on the same timeline as meals and intake.
  - **Covered by:** R36 to R40
- F4. Goals, habits and dependency tracking
  - **Trigger:** The owner sets or reviews a goal, a habit or a dependency track, or logs a value.
  - **Actors:** A1
  - **Steps:** Define it with a measure; the app checks it from saved data where it can; the owner logs what the data cannot show.
  - **Outcome:** Each goal, habit and track shows where it stands, with the evidence.
  - **Covered by:** R41 to R47
- F5. Plan on request
  - **Trigger:** The owner asks for a training plan or a day plan.
  - **Actors:** A1, A2
  - **Steps:** The AI writes the plan from the saved records; the app checks it against the owner's rules; the owner confirms, edits or rejects.
  - **Outcome:** A confirmed plan, with the records and the goal behind each session named.
  - **Covered by:** R13, R18, R48 to R52
- F6. Dashboards
  - **Trigger:** The owner wants to know where things stand.
  - **Actors:** A1
  - **Steps:** Open the main view; drill into one area; overlay measures on one time axis.
  - **Outcome:** The owner sees whether they are on track and why.
  - **Covered by:** R53 to R58
- F7. Import
  - **Trigger:** A step is built and the prototype's files for its part are at hand.
  - **Actors:** A1
  - **Steps:** The step's import reads the old files and saves them as records marked as imported.
  - **Outcome:** History starts before the app did.
  - **Covered by:** R59 to R61

### Requirements

**Access and sign-in**

- R1. The app shall be one installable web app that works on a phone and on a laptop from one address.
- R2. When a signed-out person opens the app, the app shall send them to Sport Hub's sign-in server and bring them back signed in.
- R3. If the signed-in account is not the owner's, then the app shall refuse access and shall save nothing for that account.
- R4. The service shall refuse every request that carries no valid sign-in.
- R5. If the sign-in server cannot be reached, then the app shall say that sign-in is unavailable.

**Saved data**

- R6. The app shall keep every confirmed record across restarts and deploys.
- R7. The app shall save with every record its source (typed, AI proposal, Garmin or import), its time and who wrote it.
- R8. The owner shall be able to export all of their data in an open format at any time, from the first saved record.
- R9. The owner shall be able to erase their data, as a whole or one part at a time, from the first saved record.
- R10. The app shall show times in the owner's time zone and amounts in metric units.
- R11. The repository, its test data and its articles shall hold no real personal or health data.
- R12. The Garmin sign-in and the AI providers' keys shall be kept in a secret store, never in a repository file and never shown or logged.

**AI rules**

- R13. The app shall treat every AI output as a proposal and shall save it as the owner's record only after the owner confirms or edits it.
- R14. When the owner confirms a meal proposal, the app shall keep the AI proposal beside the confirmed meal so the difference can be measured.
- R15. Every AI feature shall work on Claude and on OpenAI, chosen by a setting.
- R16. The app may send any of the owner's records, including medication and dependency records, to the AI providers to produce proposals and plans.
- R17. A meal-photo proposal shall take at most 5,000 ms and at most 15,000 tokens.
- R18. Each AI plan shall name the records it was built from.
- R19. The AI shall give no diagnosis, no dosing and no treatment advice.

**Step 1: foundation**

- R20. When step 1 is live, the owner shall be able to sign in at the production address on a phone and on a laptop, install the app and see its shell.
- R21. The app's menu shall show only the parts that are built.
- R22. The live service shall answer a health check, and every pull request shall run the project's checks before merge.

**Step 2: meals and targets**

- R23. When the owner submits a meal photo, the app shall return a proposal with the items, each item's portion, calories, macros and micronutrients.
- R24. When the owner types a meal in plain words, the app shall return a proposal of the same shape.
- R25. The owner shall be able to confirm a proposal, edit portions, add or remove items, or reject it.
- R26. The app shall hold daily targets for calories and macros, set from the owner's rules for body mass, day type and goal phase.
- R27. The app shall show each day's confirmed totals against that day's targets.
- R28. While a fasting window covers a day, the app shall not flag that day's empty log as a shortfall.
- R29. Step 2 shall import the prototype's past meals.

**Step 3: medication, supplements and care routines**

- R30. The owner shall be able to define a medication or supplement plan with substance, dose, unit, schedule, start date, end date and purpose.
- R31. A plan shall support a dose that changes over time and a course that ends on a date.
- R32. The owner shall be able to define a care routine (skin, teeth or other) with its steps and its schedule.
- R33. When the owner opens the app, the app shall list everything due today from the plans and routines.
- R34. The owner shall be able to mark each due item done or skipped, and the app shall save the time.
- R35. The app shall send no reminders and no notifications.

**Step 4: Garmin sleep and training**

- R36. The app shall sign in to Garmin with the owner's account and sync sleep and training data once a day and on request.
- R37. The app shall save sleep sessions with their stages and recovery measures, and training activities with their load and readiness measures.
- R38. The app shall not fetch a day it has already saved, and a repeated sync shall neither duplicate nor change saved days.
- R39. If a sync fails or Garmin refuses the sign-in, then the app shall keep showing the last saved data and shall say when the last sync worked.
- R40. Step 4 shall import the prototype's Garmin archive.

**Step 5: goals, habits and dependency tracking**

- R41. The owner shall be able to define a goal with a measure, a target value, a deadline and a priority rank.
- R42. The app shall show for each goal whether it is ahead, on track, at risk, off track or stalled, with the evidence.
- R43. The owner shall be able to log body weight, and a goal shall be able to use it as its measure.
- R44. The owner shall be able to define a habit as a measurable condition over a period.
- R45. Where a habit's condition can be checked from saved data, the app shall check it without the owner ticking it.
- R46. The owner shall be able to keep a dependency track as abstinence (time elapsed and milestones) or as reduction (a target per period and the trend against it).
- R47. The app shall present dependency tracking as measurement only and shall point to professional support, offering no treatment and no crisis help.

**Step 6: training and day plans**

- R48. When the owner asks, the AI shall write a training plan for the week and a day plan for today from the saved records.
- R49. The app shall hold the owner's rules: their priority order and the hard rules no plan may break.
- R50. If a plan breaks one of the owner's rules, then the app shall not show it and shall have it written again.
- R51. Each planned session shall say which goal it serves.
- R52. The owner shall be able to confirm, edit or reject a plan, and only a confirmed plan shall be saved as the plan.

**Step 7: dashboards**

- R53. The main view shall show, per area, whether the owner is on track, and today's most important action.
- R54. Each area shall have its own view with its goals, trends and habits.
- R55. The owner shall be able to overlay two or more measures on one time axis.
- R56. The app shall show measured, confirmed and AI-estimated values so that they can be told apart.
- R57. The app shall show the measured AI error: the difference between proposed and confirmed meals over time.
- R58. Each goal shall have a roadmap view with its milestones and its projected landing date.

**Import**

- R59. Each import shall mark its records as imported.
- R60. A repeated import shall create no duplicates.
- R61. The prototype's journal shall not be imported.

**Design and building in public**

- R62. The owner shall approve a walkable design of each screen before it is built.
- R63. The app shall have a modern dark look of its own, not a generic dashboard look.
- R64. Each of the seven steps shall ship with one article tied to a tag in the repository.

### Acceptance Examples

- AE1. **Covers R3.** Given a person who created an account on the shared sign-in server, when they open TopEnd and sign in, then they see a refusal and no record exists for them.
- AE2. **Covers R14, R57.** Given a photo proposal of 620 kcal that the owner edits to 800 kcal and confirms, when the owner opens the AI error view, then that meal counts as 180 kcal under.
- AE3. **Covers R15.** Given the setting is switched from Claude to OpenAI, when the owner submits a meal photo and asks for a day plan, then both work without any other change.
- AE4. **Covers R28.** Given a weekly fasting day with no meals logged, when the day ends, then the day shows as a fast and not as a missed target.
- AE5. **Covers R31, R33.** Given a course that halves its dose in its second week and ends after the third, when the owner opens the app in the second week, then the today list shows the halved dose, and in the fourth week it shows nothing for that course.
- AE6. **Covers R38.** Given a sync that already saved the last seven days, when the sync runs again, then no day is fetched twice and no saved value changes.
- AE7. **Covers R39.** Given Garmin refuses the sign-in, when the owner opens the sleep view, then yesterday's saved data is shown with the date of the last sync that worked.
- AE8. **Covers R50.** Given a rule that forbids two hard days in a row, when the AI writes a week with hard sessions on two days in a row, then the owner never sees that plan and receives one that keeps the rule.
- AE9. **Covers R60.** Given the meals import has run once, when it runs again on the same files, then the number of saved meals is unchanged.

### Success Criteria

- All seven steps are deployed to production and each passes its checks.
- From step 2 on, the owner can do that step's part of the routine in the app without the prototype.
- Every confirmed meal has its AI proposal beside it, and the measured error is visible in step 7.
- Every AI feature has run on both providers.
- A meal-photo proposal stays within 5,000 ms and 15,000 tokens.
- Seven articles are published, one per step.
- A later planning run can cut each step into a plan without inventing product behaviour beyond the per-step detail listed under Outstanding Questions.

### Scope Boundaries

**Deferred for later**

- Coach chat and specialised coaches.
- The journal, medical records and long-term life goals.
- Reminders and notifications.
- A native phone app and an Apple Health link.
- Other users, sign-up and anything multi-user.
- The Sport Hub data connector.
- Official Garmin partner access, other devices, and pushing workouts to the watch.
- Supplement recommendations and background pattern detection across the timeline.
- Voice logging.

**Outside this product's identity**

- Becoming part of Sport Hub's codebase.
- A shared database with Sport Hub.
- Diagnosis, dosing or treatment advice of any kind.

### Dependencies / Assumptions

- Sport Hub's sign-in server is live on the same machine before TopEnd's step 1 goes live. Today it has no entry for TopEnd, anyone may create an account on it, and its emails, sign-up fields and terms are shared by every app on it; Sport Hub's plan records that a second app needs its own answer for those.
- Signing in through Sport Hub's server makes TopEnd depend on it while running. `docs/adr/0008-standalone-connector-to-sport-hub.md` says nothing in TopEnd depends on the platform at run time and that a TopEnd user needs no platform account, so step 1 amends it. TopEnd keeps its own repository, codebase, database and deploy.
- Decisions 4, 6 and 15 replace parts of `docs/FUNCTIONAL_SPEC.md` for this release: local-first storage and offline use (P1, P5, NFR-1, NFR-3), keeping dependency and clinical data from hosted models by default (FR-ADD-2, NFR-2), and the phone as a separate capture surface (NFR-10). Step 1 records the amendment in the spec.
- Assumption: TopEnd runs on the same Oracle machine as Sport Hub's sign-in server. The go-live work is an open pull request and is not merged.
- The owner supplies the prototype's files before step 2 is planned. Their formats are unknown until then.
- Garmin's unofficial sign-in can stop working without notice; step 4 can then only show saved data.
- `docs/adr/0007-mongodb-persistence.md` already decides the database and requires export and erasure from the first saved record.
- TopEnd has no UI kit yet. One is designed and approved before the first screen is built.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Planning**

- [Affects R23 to R58][Product] Per-step detail is settled when that step is planned, with the prototype's files at hand: one-tap repeat of an earlier meal, logging sessions the watch does not record (taekwondo, mobility), urge and trigger logging, streak policies, which areas the main view shows.
- [Affects R6, R7][Product] Whether a correction keeps the earlier version of a record (the spec's append-only principle) in this release.
- [Affects R12, R36][Technical] Where the Garmin sign-in is stored and how it is renewed.
- [Affects R29, R40][Needs research] The import formats, once the files arrive.
- [Affects R1][Technical] How the web app is built and served beside the service.
- [Affects R3][Technical] How TopEnd admits only the owner's account on a sign-in server where anyone can sign up.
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
