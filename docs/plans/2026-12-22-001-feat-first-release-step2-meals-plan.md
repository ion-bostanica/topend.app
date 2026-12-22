---
title: TopEnd First Release - Step 2 Meals and Targets - Plan
type: feat
date: 2026-12-22
topic: first-release-step2-meals
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: docs/plans/2026-12-13-001-feat-first-release-plan.md
execution: code
design_manifest: docs/design/2026-12-13-first-release-step1/README.md
---

# TopEnd First Release - Step 2 Meals and Targets - Plan

## Goal Capsule

- **Objective:** The owner logs every meal in TopEnd, by photo or in plain words, confirms what the AI proposed, and sees each day's totals against targets that follow body, day type, goal phase, fasting and the day's activity. The prototype is no longer needed for meals.
- **Product authority:** The owner. Decisions 24 to 36 below were taken with the owner on 2026-12-22 and are recorded in the first-release plan in this PR.
- **Open blockers:** None.
- **Parent:** `docs/plans/2026-12-13-001-feat-first-release-plan.md`, step 2 (decision 10). Product Contract preservation: changed R14, R17, R29, R70, R79, AE9 and decision 19, per decisions 24, 29 and 33; added R84 to R87.

## Problem Frame

Step 1 put sign-in and the shell on https://topend.app. The service can already turn a photo into a proposal (one `searchFoods` call, totals computed by the service since PR #21), but it keeps confirmed meals in memory, keeps no proposal, has no typed meal, no targets and no screen. Step 2 makes meals and targets the first part the owner uses every day.

## Key Decisions

Numbered in the first-release plan's sense; the parent plan's table carries them from this PR on.

| # | Decision | Reason and accepted consequence |
|---|---|---|
| 24 | The service stores each AI proposal, photo or typed, as an unconfirmed proposal with provider, model, time taken and tokens, apart from meals; confirming links the meal to it; a rejected proposal is kept and erased with the meals. ADR 0011 is amended. | R14 and R81 need the proposal beside the meal. Accepted: proposals take space and are personal data (export and erasure cover them). |
| 25 | Targets: resting energy by Mifflin-St Jeor from weight, height, age and sex, asked in a first-login onboarding; day energy = resting energy × daily-living factor + the day's activity energy; protein and fat in g/kg per day type; carbs fill the rest; the goal phase adds or takes a share of energy. Every factor has an editable default and keeps its history. Each target shows the weight it used and its date. | The owner chose "the most reliable formula" that adjusts with the day's activities. Accepted: the defaults are general, not personal, until the owner edits them. |
| 26 | Activity energy comes through an out-port. Until step 4, the weekday's day type gives a planned estimate; a recorded activity replaces it and today's target updates. No manual activity logging in step 2. | Garmin plugs in at step 4 without touching the targets. Accepted: until then a day's target is a plan, not a measure. |
| 27 | Day types are Hard, Easy and Rest, one per weekday. | Step 6 reuses them without a migration. |
| 28 | A fasting window is a start (weekday and local time) and a length in hours. A day is a fast when a window covers its whole local calendar day in the owner's time zone. | Simple to set and to check (AE4). |
| 29 | The owner waits on screen for a photo proposal. Each proposal records time and tokens and shows them against top ends of 5,000 ms and 15,000 tokens; over is shown as over, not failed; the call fails only past 60 seconds. R17 and R70 are amended. | The owner chose waiting over a background job. Accepted: a slow provider is visible, not hidden. Deviation from the kit's leave-able job. |
| 30 | A confirmed meal can be corrected or deleted. Every change saves a new version and keeps the old ones; delete hides the meal from totals and averages and keeps it until erased; the AI error uses the latest version. | Spec principle P6 (append-only). Accepted: storage grows with every edit. |
| 31 | Every screen part the kit does not draw is built from the kit's own components and tokens, recorded as a deviation, and walked by the owner on production before acceptance. | The owner chose to build all now. Accepted: the owner may send a part back after it ships. |
| 32 | A reduced copy of each meal photo (long edge at most 1,280 px, JPEG, about 300 KB) is kept with its proposal; originals are never stored. Export and erasure include it. | Lets the owner see what the AI saw. |
| 33 | The prototype has no files: R29, AE9, R79 and decision 19 are dropped. Export (R8) is one zip of JSON records (source, time, author; proposals beside meals; meal versions; settings history) plus the reduced photos. | Nothing to import and nothing that must read the export. |
| 34 | Goal phases are "Lose fat", "Get stronger" and "Stay steady", as drawn in the kit. | Matches the approved onboarding. |
| 35 | A typed meal goes through the same stored proposal, the same agent and both providers. The AI-error running average is shown apart for photo and typed meals, each with its count. | One pipeline; the two errors differ in kind. |
| 36 | The functional spec's FR-NUT-5 is reworded to decision 25. | The spec named a prototype file that does not exist. |

**Defaults** (decision 25; each shows "default" until the owner edits it): daily-living factor 1.2; planned activity energy Hard 600 kcal, Easy 300 kcal, Rest 0 kcal; protein Hard 2.0, Easy 1.8, Rest 1.6 g/kg; fat Hard 1.0, Easy 0.9, Rest 0.8 g/kg; goal phase Lose fat −15 %, Get stronger +10 %, Stay steady 0 %.

**API contract** (the web units build against it in parallel with the API units; paths under `/api`, author always from the session):

- `POST /nutrition/proposals` multipart `photo` (+ `takenAt`) or JSON `{text}` → 201 proposal `{id, source: photo|typed, provider, model, durationMs, tokens, items[], totals, confidence, photo: url|null, status: unconfirmed, createdAt}`; no food found → 201 with empty `items`; past 60 s → 504.
- `POST /nutrition/proposals/{id}/reject` → 204. `GET /nutrition/photos/{id}` → `image/jpeg`.
- `POST /nutrition/meals {proposalId, eatenAt, items[]}` → 201 meal `{id, proposalId, source, author, eatenAt, version, items[], totals, aiError: {kcal, proteinG, carbsG, fatG}, changedAt|null}`; `PUT /nutrition/meals/{id}` → new version; `DELETE /nutrition/meals/{id}` → 204, hidden.
- `GET /nutrition/days?from&to&zone` → `[{date, totals, meals[]}]`; `GET /nutrition/ai-error` → `{photo: {count, meanKcal, meanAbsKcal}, typed: {…}}`.
- `GET|PUT /nutrition/profile {heightCm, birthDate, sex: female|male, weightKg, weightDate, zone}` (404 until onboarding); `GET|PUT /nutrition/settings {dayTypes{MONDAY…SUNDAY}, goalPhase, fastingWindows[{startDay, startTime, hours}], factors{…}}` with `GET /nutrition/settings/history`.
- `GET /nutrition/targets?from&to` → `[{date, dayType, fast, energyKcal, proteinG, fatG, carbsG, weightKg, weightDate, activity: {source: planned|recorded, kcal}, defaults[]}]`.
- `GET /nutrition/export` → `application/zip`; `DELETE /nutrition/data/{meals|targets|all}?confirm=<part>` → `{erased{…}}`.

## Requirements

Carried from the parent plan (amended where decisions 24 to 36 say so) and added (R84 to R87).

**Saved data**

- R6. The service shall keep every proposal, meal, meal version, profile and settings change across restarts and deploys.
- R7. The service shall save with every record its source (photo, typed or AI proposal), its time and the signed-in owner as author, never taken from the request body.
- R8. The app shall let the owner export all meal and target records at any time as one zip of JSON records with their reduced photos.
- R9. When the owner erases data, the service shall remove it from the database and from the backups, shall write no record content to its logs, and the app shall state that copies already sent to the AI providers are outside its reach.
- R66. When the owner asks to erase, the app shall, before erasing, name what will be erased, offer the export in R8, and ask the owner to confirm twice.
- R10. The app shall show times in the owner's time zone and amounts in metric units.
- R68. The service shall deliver saving, source marking, export and erasure for every record step 2 adds.

**AI rules**

- R13. The service shall save an AI output as the owner's meal only after the owner confirms or edits it.
- R14. When the service returns a proposal, it shall store it as an unconfirmed proposal apart from meals, and when the owner confirms, it shall link the meal to that proposal.
- R15. The service shall produce photo and typed proposals on Claude and on OpenAI, chosen by the existing setting.
- R17. The service shall record for each proposal its time and tokens, and the app shall show them against top ends of 5,000 ms and 15,000 tokens, a proposal over a top end shown as over, not failed.

**Meals**

- R23. When the owner submits a meal photo, the service shall return a proposal with the items, each item's portion, calories, macros and micronutrients.
- R24. When the owner types a meal in plain words, the service shall return a proposal of the same shape.
- R25. When a proposal is shown, the app shall let the owner confirm it, edit portions, add or remove items, or reject it.
- R71. The app shall default a meal's time to the photo's capture time, or to now for a typed meal, and shall let the owner change it before confirming.
- R70. If a proposal fails, takes longer than 60 seconds or finds no food, then the app shall say so, keep the photo or text, and let the owner try again or type the meal instead.
- R78. If there is no connection or the service cannot be reached when the owner captures a meal, then the app shall say so, keep the photo or typed text on the device with its time, and list unsent captures on the Nutrition screen until the owner resends or discards them.
- R81. The app shall show for each confirmed meal the difference between its AI proposal and its latest version, and running averages for photo and for typed meals, each with the number of meals behind it, counting only meals captured in the app.
- R85. When the owner corrects or deletes a confirmed meal, the service shall save a new version and keep the earlier ones, and a deleted meal shall leave totals and averages but stay saved until erased.
- R86. The service shall keep a reduced copy of each meal photo, long edge at most 1,280 px in JPEG, with its proposal and shall never store the original.

**Targets**

- R84. When the owner opens the app without a profile, the app shall ask for height, birth date, sex, body weight and time zone before showing targets.
- R80. The app shall let the owner set body weight, the day type (Hard, Easy, Rest) for each weekday, the goal phase and standing fasting windows, and each target shall show the weight it used and that weight's date.
- R26. The service shall compute each day's calorie and macro targets from the owner's profile, the day's type and activity energy, the goal phase and the factors in effect on that day.
- R87. While no activity is recorded for a day, the service shall use the day type's planned activity energy, and when an activity is recorded through the activity port, the service shall use it instead.
- R27. The app shall show each day's confirmed totals against that day's targets.
- R28. While a fasting window covers a whole local day, the app shall show that day as a fast and not flag its empty log as a shortfall.

**Shell and design**

- R77. The app shall show Nutrition in the menu and open on it, the newest built part.
- R62. The owner shall approve on production every screen part built as a recorded deviation from the kit (after merge).
- R63. The app's new screens shall follow the kit's dark and light palettes, both meeting WCAG 2.2 AA.

## Acceptance Examples

- AE2. **Covers R14, R81.** Given a photo proposal of 620 kcal that the owner edits to 800 kcal and confirms, when the owner opens Nutrition, then that meal shows the AI 180 kcal under and the photo average counts it.
- AE3. **Covers R15.** Given the provider setting is switched from Claude to OpenAI, when the owner submits a photo and a typed meal, then both proposals work and record the new provider.
- AE4. **Covers R28.** Given a fasting window from Sunday 20:00 for 36 hours, when Monday ends with no meals, then Monday shows as a fast and not as a missed target.
- AE13. **Covers R26, R87.** Given a 30-year-old man, 180 cm, 80 kg, Hard day, Stay steady, all defaults, when the owner opens that day, then the energy target is (10×80 + 6.25×180 − 5×30 + 5) × 1.2 + 600 = 2,736 kcal, protein 160 g, fat 80 g and carbs 344 g.
- AE14. **Covers R85.** Given a confirmed 800 kcal meal the owner corrects to 700 kcal, when the owner opens the day, then the totals use 700 kcal, the meal shows "changed on <date>" and both versions are in the export.
- AE15. **Covers R70, R17.** Given a provider that answers in 8 s, when the owner submits a photo, then the proposal appears with its time shown over the 5,000 ms top end and nothing fails.

## Scope Boundaries

- Out: meal import from the prototype (decision 33), recurring meals and voice logging (FR-NUT-4 rest), manual activity logging, Garmin (step 4), logged body weight (step 5), the AI error over time (step 7), micronutrient targets.
- R16 (provider terms) and R19 (no diagnosis, dosing or treatment advice) stand as built; R67 (database sign-in, encryption at rest) is in place since step 1.
- debt: `ConsumptionProposal` carries Jackson schema annotations in the domain (against ADR 0010); the schema belongs in a DTO under `adapter/out/ai`.
- debt: `VisionExtractionPort` holds the extraction prompt; the prompt belongs to the AI adapter, not the out-port.
- debt: `ConsumptionService.findAll()` is public outside the in-port; queries go through the in-port.

## Placement

Owner: TopEnd API and its MongoDB (`docs/architecture/workspace.dsl`: Mongo "Records are stored from step 2"); domain nutrition (`docs/specs/topend.md` SPEC-03; module `app.topend.api.nutrition`, ADR 0010). Assumption: owner settings (body data, weight, day types, goal phase, fasting windows) belong to nutrition for now; weight sits behind an out-port so step 5 swaps the source.

- **Where:** `api/src/main/java/app/topend/api/nutrition/{domain,application,application/port/in,application/port/out,adapter/in/web,adapter/out/mongo,adapter/out/ai}`; `web/js` (new screen modules, `shell.js` PARTS); `web/tests`; `docs/dbml/`; `docs/architecture/workspace.dsl`; `docs/adr/0011`; `deployment/` for backup erasure.
- **Reuse:** `VisionExtractionPort` / `ExtractionAgent` / both adapters (extended with text, no second pipeline); the `ConsumptionProposal` shape; `Consumption` (replaced by `Meal`); `ConsumptionService` in-memory map → Mongo out-port; `NutritionController` (extended); `web/js/app.js` `api()` for every call; the author from the session principal as in `security/MeController.java` (R7), never from the request body.
- **Debt:** the three `debt:` lines under Scope Boundaries. (Re-checked after PR #21: the OpenAI/Anthropic adapter duplication is resolved by the shared `ExtractionAgent`; that line is dropped.)
- **Verdict:** reuse.

## Implementation Units

### Unit Index

| U-ID | title | files | depends-on | turns |
|---|---|---|---|---|
| U1 | API: stored proposals (photo and typed) and versioned meals in MongoDB | nutrition meals: `ConsumptionService.java`, `NutritionController.java`, `MongoMealStore.java`, `ExtractionAgent.java`, `api/pom.xml`, `docs/adr/0011-proposal-and-confirmation-are-separate-calls.md`, `docs/dbml/nutrition.dbml` | — | 55–80 |
| U2 | API: profile, settings with history, Mifflin-St Jeor targets, activity port | nutrition targets: `TargetEngine.java`, `TargetsService.java`, `TargetsController.java`, `MongoSettingsStore.java`, `api/pom.xml`, `docs/dbml/targets.dbml` | — | 40–70 |
| U3 | Web: Log a meal (photo, typed, wait, check, confirm, offline keep) | `web/js/log.js`, `web/js/pending.js`, `web/js/app.js`, `web/js/shell.js`, `web/css/kit.css`, `web/sw.js` | — | 45–75 |
| U4 | Web: Nutrition day and week, AI error, meal edit and delete, menu and opening | `web/js/nutrition.js`, `web/js/app.js`, `web/js/shell.js`, `web/css/kit.css`, `web/sw.js` | U3 | 45–75 |
| U5 | Web: first-login onboarding and the Targets section of Settings | `web/js/onboarding.js`, `web/js/settings.js`, `web/js/app.js`, `web/js/shell.js`, `web/css/kit.css`, `web/sw.js` | U3 | 40–70 |
| U6 | Export and erasure of meal and target records, backups included | `NutritionDataService.java`, `NutritionDataController.java`, `MarkerBackupEraser.java`, `web/js/settings.js`, `deployment/`, `.github/workflows/deploy.yml` | U1, U2, U5 | 45–75 |

Shared files, declared in each unit that touches them: `api/pom.xml`, `api/src/test/java/app/topend/api/MongoContainerConfig.java`, `web/js/app.js`, `web/js/shell.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/shell.spec.js`.

Waves: U1, U2, U3 (U1 and U2 run one after the other: they share `api/pom.xml`); then U4 and U5 (serialised on the shared web files); then U6.

### U1. API: stored proposals (photo and typed) and versioned meals in MongoDB

- **Goal:** Every proposal is stored with its cost, every confirmed meal is a versioned record linked to its proposal, and the day reads and AI-error averages come from MongoDB.
- **Requirements:** R6, R7, R13, R14, R15, R17, R23, R24, R70, R81, R85, R86, R68.
- **Dependencies:** none.
- **Turns:** 55–80.
- **Files:**
  - `api/src/main/java/app/topend/api/nutrition/domain/MealProposal.java` (new: id, source, provider, model, durationMs, tokens, status, items, totals, photoId, text, author, createdAt)
  - `api/src/main/java/app/topend/api/nutrition/domain/Meal.java` (new, replaces `Consumption.java`), `api/src/main/java/app/topend/api/nutrition/domain/MealVersion.java`, `api/src/main/java/app/topend/api/nutrition/domain/AiError.java`
  - `api/src/main/java/app/topend/api/nutrition/domain/Consumption.java` (deleted)
  - `api/src/main/java/app/topend/api/nutrition/application/ConsumptionService.java` (Mongo out-ports instead of the map; 60 s ceiling; time measured here)
  - `api/src/main/java/app/topend/api/nutrition/application/port/in/ConsumptionUseCase.java`
  - `api/src/main/java/app/topend/api/nutrition/application/port/out/VisionExtractionPort.java` (adds `extractFromText`; returns proposal + model + tokens)
  - `api/src/main/java/app/topend/api/nutrition/application/port/out/MealStore.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/ProposalStore.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/PhotoStore.java` (new)
  - `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoMealStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoProposalStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoPhotoStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/PhotoReducer.java` (new)
  - `api/src/main/java/app/topend/api/nutrition/adapter/out/ai/ExtractionAgent.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/ai/AnthropicExtractionAdapter.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/ai/OpenAiExtractionAdapter.java`
  - `api/src/main/java/app/topend/api/nutrition/adapter/in/web/NutritionController.java` (proposals, reject, photos, meals, days, ai-error per the API contract)
  - `api/pom.xml` (shared: Testcontainers MongoDB for adapter tests), `api/src/test/java/app/topend/api/MongoContainerConfig.java` (shared, new)
  - `docs/adr/0011-proposal-and-confirmation-are-separate-calls.md` (amendment, decision 24), `docs/dbml/nutrition.dbml` (proposals, meals, versions, photos; source photo|typed)
  - Tests: `api/src/test/java/app/topend/api/nutrition/ConsumptionServiceTest.java`, `api/src/test/java/app/topend/api/nutrition/NutritionControllerTest.java`, `api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/MongoMealStoreTest.java`, `api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/PhotoReducerTest.java`, `api/src/test/java/app/topend/api/nutrition/adapter/out/ai/ExtractionAgentTextTest.java`
- **Approach:** Extend the existing agent with a text entry (same prompt rules, text instead of media) and return model and summed tokens from the chat response; the service times the call, applies `timeout(60s)`, stores the proposal, and on confirm stores a meal whose first version links the proposal. Edits and deletes append versions; totals and averages read only the latest non-deleted version of meals with a proposal. The photo is reduced before storing (ImageIO, long edge 1,280 px, JPEG); a format ImageIO cannot read is stored as the reduced JPEG the web already sends (U3 resizes on the device).
- **Test scenarios:**
  - Photo proposal stored as unconfirmed with provider, model, durationMs and tokens; never in `days` totals.
  - Typed proposal (`{text}`) returns the same shape with `source: typed`, on a mocked Anthropic and a mocked OpenAI model (R15).
  - Proposal past 60 s → 504 and nothing stored as a meal; empty items → 201 with no items (R70).
  - Confirm links meal to proposal, sets author from the principal even when the body names another (R7); reject keeps the proposal as rejected.
  - Edit → version 2 kept with version 1; delete → hidden from `days` and `ai-error`, still in the store (R85, AE14).
  - AI error: proposal 620 kcal, confirmed 800 kcal → `aiError.kcal` 180 under; averages split photo/typed with counts (AE2, R81).
  - `PhotoReducer`: a 4000×3000 image → long edge 1,280 px JPEG; the original bytes are not stored (R86).
  - `MongoMealStoreTest`: save, version, read back after a new context (R6).
  - Unauthenticated request to every new endpoint → 401.
- **Verification:** `./mvnw -B verify` green with the new tests; ADR 0011 amendment and `nutrition.dbml` match the stored shape; spec SPEC-03 lines for proposals, versions and AI error written.

### U2. API: profile, settings with history, Mifflin-St Jeor targets, activity port

- **Goal:** The service holds the owner's profile and settings with history and computes each date's targets on read, fast days included.
- **Requirements:** R6, R7, R10, R26, R28, R80, R84, R87, R68.
- **Dependencies:** none.
- **Turns:** 40–70.
- **Files:**
  - `api/src/main/java/app/topend/api/nutrition/domain/targets/Profile.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/TargetSettings.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/DayType.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/GoalPhase.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/FastingWindow.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/TargetEngine.java`, `api/src/main/java/app/topend/api/nutrition/domain/targets/DayTarget.java` (new)
  - `api/src/main/java/app/topend/api/nutrition/application/TargetsService.java`, `api/src/main/java/app/topend/api/nutrition/application/port/in/TargetsUseCase.java`
  - `api/src/main/java/app/topend/api/nutrition/application/port/out/ProfileStore.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/SettingsStore.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/ActivityEnergyPort.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/BodyWeightPort.java`
  - `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoProfileStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoSettingsStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/activity/PlannedActivityEnergy.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/ProfileBodyWeight.java`
  - `api/src/main/java/app/topend/api/nutrition/adapter/in/web/TargetsController.java` (profile, settings, settings history, targets)
  - `api/pom.xml` (shared), `api/src/test/java/app/topend/api/MongoContainerConfig.java` (shared)
  - `docs/dbml/targets.dbml` (new)
  - Tests: `api/src/test/java/app/topend/api/nutrition/domain/targets/TargetEngineTest.java`, `api/src/test/java/app/topend/api/nutrition/domain/targets/FastingWindowTest.java`, `api/src/test/java/app/topend/api/nutrition/TargetsControllerTest.java`, `api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/MongoSettingsStoreTest.java`
- **Approach:** `TargetEngine` is pure: resting energy by Mifflin-St Jeor (age on the date), × daily-living factor, + activity energy from `ActivityEnergyPort` (one adapter now: planned by the weekday's day type), ± goal phase; protein and fat by g/kg of the weight from `BodyWeightPort` (the profile's typed weight now); carbs the remaining energy at 4 kcal/g. Settings are saved as dated versions; a date's targets use the version in effect on it. Fasting coverage is checked in the profile's zone.
- **Test scenarios:**
  - AE13 numbers exactly; a female profile uses −161; carbs never below zero.
  - Settings changed today → yesterday's target uses the old factors, today's the new; history lists both with time and author (R80).
  - `defaults[]` names every factor not yet edited.
  - Fasting: Sunday 20:00 + 36 h covers Monday wholly (fast); Sunday 20:00 + 24 h covers no whole day; a window across a DST change in the profile zone (AE4, R28).
  - `PlannedActivityEnergy` returns the day type's estimate; a stub port returning a recorded activity replaces it (R87).
  - `GET /profile` 404 before onboarding; `PUT` saves with author from the principal (R84, R7).
  - Target response carries `weightKg` and `weightDate` (R80).
- **Verification:** `./mvnw -B verify` green; spec SPEC-03 FR-NUT-5 reworded to decision 25 (decision 36), lines for profile, settings history and fast days written; `targets.dbml` matches.

### U3. Web: Log a meal (photo, typed, wait, check, confirm, offline keep)

- **Goal:** The owner logs a meal from a photo or plain words, waits on screen, checks and confirms it, and nothing captured is lost without a connection.
- **Requirements:** R10, R17, R23, R24, R25, R63, R70, R71, R78.
- **Dependencies:** none.
- **Turns:** 45–75.
- **Design:** D6 (Log), export `docs/design/2026-12-13-first-release-step1/D6-log/index.html` ("Log a meal", "Check the proposal", "Added to today", "Working and cost"); deviations: on-screen wait (decision 29), typed free-text meal (decision 35).
- **Files:**
  - `web/js/log.js` (new: photo pick or capture, resize on device to 1,280 px JPEG, capture time from EXIF else the file's time, typed text, wait with elapsed time, check with portion edit, add, remove, reject, meal time, confirm)
  - `web/js/pending.js` (new: IndexedDB keep of unsent photo or text with its time; list, resend, discard)
  - `web/js/app.js` (shared: per-call timeout so the proposal call waits 60 s)
  - `web/js/shell.js` (shared: the + entry opens Log a meal), `web/css/kit.css` (shared: only kit classes the export uses), `web/sw.js` (shared: new modules in the shell cache)
  - Tests: `web/tests/log.spec.js` (new), `web/tests/fixtures/meal.jpg` (synthetic image, no real data, R11)
- **Approach:** Build each state from the export's own markup and kit classes; every call goes through `api()` with `page.route` mocks in tests following the API contract above. The wait shows elapsed seconds; the result shows time and tokens against 5,000 ms and 15,000 tokens with "over" when above.
- **Test scenarios:** one per designed state, at 375 and 1440, with axe:
  - Photo → wait → Check the proposal with items, portions, kcal and macros → confirm → Added to today (R23, R25).
  - Typed "two eggs and toast" → same check (R24).
  - Edit a portion, add an item, remove an item, reject (proposal reject call made) (R25).
  - Meal time defaults to the photo's capture time; typed defaults to now; changed before confirm is what is sent (R71).
  - Proposal over 5,000 ms and 15,000 tokens → both shown as over, confirm still works (R17, AE15).
  - 504, error and empty items → message, photo kept, Try again and Type it instead (R70).
  - Offline → "No connection" message, capture kept; reload lists it; resend and discard work (R78).
- **Verification:** `npx playwright test` green (axe clean in both palettes); side-by-side comparison with the D6 export at 375 and 1440, differences only the recorded deviations.

### U4. Web: Nutrition day and week, AI error, meal edit and delete, menu and opening

- **Goal:** The owner opens the app on Nutrition and sees each day's meals and totals against its targets, the AI error per meal and its running averages, and can correct or delete a meal.
- **Requirements:** R10, R27, R28, R63, R77, R78, R81, R85.
- **Dependencies:** U3.
- **Turns:** 45–75.
- **Design:** D5 (Nutrition), export `docs/design/2026-12-13-first-release-step1/D5-nutrition/index.html` (week bars, day level against the top end, macros); D2 (menu and opening). Deviations: per-meal AI error line, averages band, fast-day state, edit and delete with versions, unsent captures list (decision 31).
- **Files:**
  - `web/js/nutrition.js` (new: day and week from `days` and `targets`, fast day, meals with AI error and "changed on", edit through U3's check, delete with one confirm, averages band, unsent captures from `pending.js`)
  - `web/js/shell.js` (shared: PARTS gains Nutrition; opens on it, R77), `web/js/app.js` (shared), `web/css/kit.css` (shared), `web/sw.js` (shared)
  - Tests: `web/tests/nutrition.spec.js` (new), `web/tests/shell.spec.js` (shared: menu and opening)
- **Approach:** Reuse U3's check view for edits; read day totals from `days`, targets from `targets`, averages from `ai-error`; dates and times in the profile's zone.
- **Test scenarios:** one per designed state, at 375 and 1440, with axe:
  - Day under, at and over target; week bars for seven days (R27).
  - Fast day with no meals → "Fast", no shortfall; fast day with meals → "fast day, meals logged" (R28, AE4).
  - Meal with AI 180 kcal under; averages band "photo · n meals", "typed · n meals"; no band text claims precision with fewer than three meals (R81, AE2).
  - Edit → "changed on <date>"; delete → gone from totals (R85, AE14).
  - Unsent captures listed with resend and discard (R78).
  - Menu shows Home and Nutrition only; a fresh open lands on Nutrition (R77).
- **Verification:** `npx playwright test` green; side-by-side comparison with the D5 and D2 exports at 375 and 1440, differences only the recorded deviations.

### U5. Web: first-login onboarding and the Targets section of Settings

- **Goal:** The owner gives body data once at first login and sets day types, goal phase, fasting windows and factors in Settings, seeing the targets they give.
- **Requirements:** R10, R63, R80, R84.
- **Dependencies:** U3.
- **Turns:** 40–70.
- **Design:** D8 (Settings), export `docs/design/2026-12-13-first-release-step1/D8-connections-settings/index.html` (Settings, onboarding with Main goal "Lose fat / Get stronger / Stay steady"); D2 (shell). Deviations: onboarding body fields, the Targets section (decision 31).
- **Files:**
  - `web/js/onboarding.js` (new: height, birth date, sex, weight with its date, time zone from the device, main goal)
  - `web/js/settings.js` (new: Settings with the Targets section: day type per weekday, goal phase, fasting windows with the days each covers, factors marked "default", resulting targets with weight and date, history)
  - `web/js/shell.js` (shared: onboarding before the first screen when `profile` is 404; Settings entry where the kit puts it), `web/js/app.js` (shared), `web/css/kit.css` (shared), `web/sw.js` (shared)
  - Tests: `web/tests/onboarding.spec.js`, `web/tests/settings.spec.js` (new), `web/tests/shell.spec.js` (shared)
- **Approach:** Kit form controls and segmented choices only; every save is a `PUT` and re-reads `targets` so the resulting numbers update in place.
- **Test scenarios:** one per designed state, at 375 and 1440, with axe:
  - First login with 404 profile → onboarding; saved → Nutrition; second login skips it (R84).
  - Day types per weekday saved; goal phase choice; factor edited loses "default" (R80).
  - Fasting window Sunday 20:00 for 36 h lists "covers Monday" (R80).
  - Targets show weight and its date (R80).
  - Metric units and the profile's zone throughout (R10).
- **Verification:** `npx playwright test` green; side-by-side comparison with the D8 and D2 exports at 375 and 1440, differences only the recorded deviations.

### U6. Export and erasure of meal and target records, backups included

- **Goal:** The owner exports everything step 2 saves as one zip and erases it whole or by part, the backups included.
- **Requirements:** R8, R9, R66, R68, R63.
- **Dependencies:** U1, U2, U5.
- **Turns:** 45–75.
- **Design:** D8 (Settings, Privacy: export and erase). No deviation.
- **Files:**
  - `api/src/main/java/app/topend/api/nutrition/application/NutritionDataService.java`, `api/src/main/java/app/topend/api/nutrition/application/port/in/NutritionDataUseCase.java`, `api/src/main/java/app/topend/api/nutrition/application/port/out/BackupEraser.java` (new)
  - `api/src/main/java/app/topend/api/nutrition/adapter/in/web/NutritionDataController.java` (export zip, erase by part with `confirm`)
  - `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoMealStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoProposalStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoPhotoStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoProfileStore.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/mongo/MongoSettingsStore.java` (export and erase methods)
  - `api/src/main/java/app/topend/api/nutrition/adapter/out/backup/MarkerBackupEraser.java` (new: writes an erase marker to the mounted folder)
  - `deployment/topend-erase.path`, `deployment/topend-erase.service` (new: on a marker, a fresh dump, then every older archive deleted, then the marker), `docker-compose.prod.yml` (marker folder mounted into the api), `deployment/README.md`, `.github/workflows/deploy.yml` (installs and enables the systemd user units on deploy)
  - `web/js/settings.js` (shared: Privacy section with Export, Erase by part, names what goes, offers export, confirms twice, states AI copies are out of reach), `web/css/kit.css` (shared), `web/sw.js` (shared)
  - Tests: `api/src/test/java/app/topend/api/nutrition/NutritionDataServiceTest.java`, `api/src/test/java/app/topend/api/nutrition/NutritionDataControllerTest.java`, `web/tests/privacy.spec.js` (new)
- **Approach:** The zip holds one JSON file per record kind (each record with source, time and author; proposals beside meals; every meal version; settings history) and `photos/<id>.jpg`. Erase removes the part's records, then asks `BackupEraser` for a fresh dump that replaces every older archive. Erase is logged by part and count only.
- **Test scenarios:**
  - Export after two meals, an edit and a settings change → zip with proposals, meals with both versions, profile, settings history and photos (R8, AE14).
  - Erase `meals` with a wrong or missing `confirm` → 400, nothing erased; with `confirm=meals` → meals, versions, proposals and photos gone, targets kept; `all` erases both (R9).
  - The erase writes the marker; the captured logs hold no record field values (R9).
  - Web: Erase names the part, offers Export, needs two confirms, then shows what was erased and the AI-providers sentence (R66, R9); axe clean at 375 and 1440 (R63).
  - `topend-erase.service` script run against a folder of fake archives keeps only the new dump.
- **Verification:** `./mvnw -B verify` and `npx playwright test` green; side-by-side comparison with the D8 export at 375 and 1440; deploy installs `topend-erase.path` (deploy log shows it enabled).

## Definition of Done

- U1 to U6 merged in one PR and deployed: a green `deploy.yml` run on `main` whose Health check prints "/actuator/health reports UP".
- Every R-line above has a passing test or a recorded production check (Operator steps).
- Functional spec updated for every behaviour this plan changes.
- ADR 0011 amended (decision 24); `nutrition.dbml` and `targets.dbml` match the stored records.
- The first-release plan carries decisions 24 to 36 and the amended R-lines; the ledger marks S2 Doing with this plan.
- Design deviations recorded in the manifest (`after 2026-12-22-001-feat-first-release-step2-meals-plan`) and walked by the owner on production.
- No real personal or health data in the repository or test fixtures (R11).

## Operator steps

1. Sign in to https://topend.app in the browser pane; the operator chooses the Google account (browser pane, sign-in). Needed for steps 2 and 3.
2. The owner session walks onboarding, Settings › Targets, Log a meal (photo and typed), Nutrition day and week, edit and delete, export and erase of one part on production in the browser pane, compares each with the kit at 375 and 1440 and records the result; the owner accepts or sends back each deviation (browser pane; the owner's part: accept or send back). Proves R62.
3. The owner session reads the time and tokens of the first production photo proposals on the configured provider and records them under "R17 measures" in this plan (browser pane). Informs R17.

## Sources

- `docs/plans/2026-12-13-001-feat-first-release-plan.md`
- `docs/specs/topend.md` (SPEC-03)
- `docs/adr/0007-mongodb-persistence.md`, `docs/adr/0010-hexagonal-per-feature-modules.md`, `docs/adr/0011-proposal-and-confirmation-are-separate-calls.md`
- `docs/design/2026-12-13-first-release-step1/README.md`
- `deployment/README.md`, `docker-compose.prod.yml`
