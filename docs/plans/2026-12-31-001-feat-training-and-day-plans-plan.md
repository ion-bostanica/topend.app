---
title: Training and Day Plans - Plan
type: feat
date: 2026-12-31
topic: training-and-day-plans
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-31-first-release-step6-plans
execution: code
storm: docs/storms/2026-12-31-first-release-step6-plans
design_manifest: docs/design/2026-12-31-first-release-step6/README.md
---

# Training and Day Plans - Plan

## Goal Capsule

- **Objective:** The owner asks for a week or a day of training and gets a plan that fits their goals, their recovery and their own rules, and nothing in it counts until they confirm it.
- **Means:** One new module, `planning`, that writes a plan as a saved request and checks it in code; the week plan and its rules in Body; the day plan on Today.
- **Authority:** The owner's answers of 2026-12-31 (`docs/storms/2026-12-31-first-release-step6-plans/answers.md`), then the approved folder (`docs/storms/2026-12-31-first-release-step6-plans`), then the first-release plan (`docs/plans/2026-12-13-001-feat-first-release-plan.md`).
- **Stop when:** something the folder approves cannot be built as written, or a change would send the AI provider more than R163 names.
- **Execution profile:** ten units in one pull request, invented data only in tests, pictures and fixtures.

---

## Product Contract

### Summary

Step 6 of the first release. The AI writes a training plan for the week and a day plan for today from the owner's records; the app checks each against the owner's rules before showing it; the owner confirms, edits or rejects. A confirmed plan sets the food targets of its days.

### Key Decisions

- **The AI reads everything except medication, care and dependency tracking** (session-settled: user-directed — chosen over sending medication and care too, and over training and goals only: recovery and fasting matter for a hard day, a medicine name does not). Governs R163, R164, R179.
- **A confirmed plan sets the food targets of its days** (session-settled: user-directed — chosen over targets from Settings alone and a choice at each confirm: food follows the training that is planned). Governs R181.
- **A day plan may change today's session and says why** (session-settled: user-directed — chosen over setting the time only and two separate plans: a bad night should count). Governs R180.
- **The app shows what was recorded and never says done or missed** (session-settled: user-directed — chosen over a tick and an automatic match: the watch misses some training). Governs R182.
- **A session serves a goal or a habit** (session-settled: user-directed — chosen over a goal only and no goal at all: a habit is a purpose too). Governs R51, R162.
- **The week plan is in Body, the day plan on Today** (session-settled: user-directed — chosen over both under Goals and a screen under More: each stands next to what it is compared with). Governs R184.

### Requirements

**From the first-release plan, word for word**

- R48. When the owner asks, the AI shall write a training plan for the week and a day plan for today from the saved records.
- R49. The app shall hold the owner's plan rules: their priority order; hard rules of fixed types that the app checks itself, each with the owner's values (such as no two hard days in a row, rest days, a maximum of sessions per week, no session inside a time window); and free-text rules, sent to the AI as guidance and shown as not checked by the app. Each plan shall list which rules were checked and which were guidance only.
- R50. If an AI-written plan breaks one of the owner's hard rules, then the app shall not show it and shall have it written again, at most three times. While a plan is rewritten the app shall say that the plan is being written. After the third failure the app shall show no plan and shall name the rule that kept failing.
- R51. Each planned session shall say which goal it serves.
- R52. The owner shall be able to confirm, edit or reject a plan, and only a confirmed plan shall be saved as the plan.
- R75. A day plan shall schedule only the sessions it proposes and the items already in the owner's plans and routines. It shall add no substance and change no dose, and the check in R50 shall reject a plan whose medication or supplement items differ from the saved plans.
- R83. If the owner's edit to a plan breaks a hard rule, then the app shall name the rule and still let the owner confirm, and the saved plan shall keep which rule was overridden and when.

**Asking**

- R160. When the owner asks for a week plan, the app shall let them choose this week from today on or next week, a week being Monday to Sunday in the profile's time zone. A day plan is for today only.
- R161. A plan shall give each of its days no session or up to three, each with its kind, start time, length, effort (hard or easy), a reason in at most 160 characters, and the goal or habit it serves. A day with a hard session is a Hard day, a day with only easy sessions an Easy day, and a day without one a Rest day.
- R162. The app shall let a session name an active habit in place of a goal. If the owner has no active goal and no active habit that may be sent (R163), then the app shall write no plan and shall offer to make one; when the only ones are measured by a medication, supplement or routine, it shall say why they do not count.
- R163. When a plan is written, the service shall send the AI provider only: active goals and habits with their results, weigh-ins, nights with their recovery measures, recorded activities, food totals and targets per day, day types, fasting windows, the plan rules and the confirmed plan. It shall send no medication, supplement, care routine, mark, dependency track or use, no meal or food name, and no goal or habit that is measured by a medication, supplement or routine.
- R164. From the release that can send these records, the Settings text and the privacy page shall name what is sent for a plan, that it is sent only when the owner asks for one, and that medication, care and dependency tracking are never sent.
- R165. Each plan shall name the kinds of records it was built from, with their days and number, and the goals and habits by name.

**While it is written**

- R166. When the owner leaves the screen, the service shall go on writing, and the app shall show the plan, or that it is still being written, on any device they open next. While a week plan or a day plan is being written, a second request for the same kind shall lead to the running one.
- R167. If one answer of the AI takes longer than 60 seconds, a request longer than five minutes, or the service restarts in between, then the app shall say that no plan was written and why, and shall offer to try again.
- R168. An answer of the AI that lacks a day, names a goal or habit that is not active, or has a session that starts before the time of asking or runs past midnight shall count as broken under R50 and shall be named as "the plan was not complete" if it keeps failing.
- R169. Each plan shall show which AI model wrote it, how long that took and how many times it was written.

**Rules**

- R170. The app shall check four types of rule: no two hard days in a row; rest days, as a least number per week, as fixed weekdays or both; a largest number of sessions per week; and no session between two clock times, on every day or on chosen weekdays. A window over midnight belongs to the weekday it starts on, and the form shall say so.
- R171. The app shall check a plan together with the confirmed days around it: the week from Monday to Sunday for the numbers per week, and the day before and after for hard days. Where a day of the week is covered by neither, the least number of rest days shall be taken in proportion to the covered days, rounded down, and the largest number of sessions shall stay as it is. A rule shall count as broken only by what the new or changed sessions break or make worse, so a rule the owner overrode on another day does not refuse a plan for today.
- R172. The owner shall be able to add, change, order and remove rules. A saved plan shall keep the rules as they were when it was checked, and a changed rule shall change no saved plan.
- R173. If more than one hard rule kept failing, then the app shall name the first in the owner's order. All hard rules shall hold whatever their order; the order tells the AI which guidance matters more.

**Confirming and changing**

- R174. The owner shall be able to add, change and remove sessions in a plan before and after confirming it, from today on; a change to a confirmed plan is a new version and the earlier ones stay saved.
- R175. When the owner confirms a week plan, it shall replace the confirmed plan of its days from today on and leave earlier days as they were. Today's confirmed sessions that start before the time of asking shall stay in every new plan, and shall count in its day type and its rules.
- R176. An unconfirmed plan shall wait until the owner answers it, asks for a new one of its kind, or its last day is over; then no screen shows it.
- R177. The owner shall be able to remove a confirmed plan from today on.
- R178. If a week plan, a day plan or a rule was changed, replaced or removed on another device, then the app shall refuse to save over it and shall show the present one.

**The day plan**

- R179. The app itself shall list today's medication, supplements and routines in the day plan, at their saved part of the day and time and with their saved dose, as they are when the plan is looked at. They cannot be changed there, and as-needed plans are not listed.
- R180. When a day plan differs from today's session in the confirmed week plan, it shall name the change and the reason, and confirming it shall change today in the week plan. Today has one confirmed plan: the last confirm, change or removal, from Body or from Today, sets it for both.

**What follows from a plan**

- R181. The food targets of a day in a confirmed plan shall use that plan's day type, and Nutrition shall say so; any other day shall use the fixed week in Settings. A plan confirmed, changed or removed shall change no food target of a day that is over. Erasing plans is the exception: every day follows Settings again until the erase is undone, and the erase text shall say so.
- R182. When a planned day is over, and today as training comes in, the plan shall show what was recorded that day beside its sessions, and shall not call a session done or missed. It shall say "Nothing recorded" only for a day whose data are complete, and otherwise "Nothing from your watch yet".

**Where it is, and its records**

- R184. Body shall show the week plan above the recorded training and lead to the plan rules. Today shall show today's planned sessions and offer the day plan.
- R185. The export shall include every plan request, plan version and rule version. The app shall erase plans and rules as one part, with the seven days to undo of the other parts, and "Everything" shall include them. An erase of either shall end a plan that is being written, and nothing of it shall be saved.
- R186. A plan shall keep the goal or habit a session serves by reference, not by name; when that goal or habit was removed or erased, the plan shall say it is no longer there.
- R187. If there is no connection or the service cannot be reached, then the app shall say that plans need a connection and shall keep nothing of a plan on the device.
- R188. The log shall hold only numbers about a plan request: time, tokens, how many times it was written, and the type of a rule that failed.
- R189. Meals and plans shall work on OpenAI again, on a model OpenAI still serves (issue 22). (after merge)

### Acceptance Examples

- AE3. **Covers R15.** Given the setting is switched from Claude to OpenAI, when the owner submits a meal photo and asks for a day plan, then both work without any other change.
- AE8. **Covers R50.** Given a rule that forbids two hard days in a row, when the AI writes a week with hard sessions on two days in a row, then the owner never sees that plan and receives one that keeps the rule.
- AE12. **Covers R50.** Given every rewrite of a plan still breaks the same rule, when the third rewrite fails, then the owner sees no plan and the name of that rule.
- AE20. **Covers R163.** Given a goal that counts the days a medication was taken and a goal on body weight, when the owner asks for a plan, then the request to the AI holds the weight goal, and neither the other goal nor any medication name.
- AE21. **Covers R171.** Given at least two rest days per week and no plan for Monday to Wednesday, when the owner asks on Thursday for the rest of the week, then the four days need at least one rest day. Given Monday and Tuesday were confirmed as rest days, then Thursday to Sunday need none.
- AE26. **Covers R171.** Given a confirmed week that keeps every rule, with rest on Monday and Tuesday and one session on each other day, when the owner asks on Thursday for a day plan with one session, then no rule fails.
- AE27. **Covers R175.** Given a hard run confirmed for 07:00, when the owner asks for a day plan at 19:00, then the run stays in the plan and today stays a Hard day.
- AE22. **Covers R180, R181.** Given a confirmed week with a hard session today, when the owner confirms a day plan with an easy one, then the week shows the easy session, today's food target is that of an Easy day, and yesterday's target stays as it was.
- AE23. **Covers R181.** Given a confirmed week plan, when the owner removes it on Wednesday, then Monday and Tuesday keep the plan's day types and Wednesday to Sunday follow Settings.
- AE24. **Covers R83.** Given a rule of no session between 21:00 and 07:00, when the owner moves a session to 21:30, then the app names the rule, lets them confirm, and the saved plan says which rule was overridden and when.
- AE25. **Covers R166, R167.** Given a plan being written, when the service restarts, then the owner reads that no plan was written because the service restarted, and can try again.

### Scope Boundaries

**Deferred for later**

- A note to the AI with one request, and chat.
- A new plan by itself after a missed session, and reminders.
- Meals inside the day plan.
- Asking for, reading or editing a plan without a connection.
- Sending sessions to the watch.

**Outside this work**

- Dashboards and predicted dates (step 7).
- Publishing the article: the draft is part of this step, the owner publishes it.

### Dependencies / Assumptions

- The age, sex and height in the profile are not sent for a plan.
- For a plan the service sends the last 14 days of nights and food, the last 28 days of activities and weigh-ins.
- A walk counts as recorded training beside a session, as on Body today.
- A goal's or habit's own name is sent as the owner typed it, and may itself name a medicine.
- The AI's reasons are not checked for what they say; only their length is. The instructions forbid medicines, doses and medical advice (R19).
- OpenAI's named successor cannot call tools on the interface TopEnd uses, so meals and plans use two different OpenAI models (ADR 0027).

---

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). One new module, `planning` (`docs/adr/0010-hexagonal-per-feature-modules.md`). It reads `goals`, `nutrition` and `wearable` through outgoing adapters and fills one outlet of `nutrition`; only `data` reads it.
- **Where** — `api/src/main/java/app/topend/api/planning/**` and its tests; `api/src/main/java/app/topend/api/ai/**` (shared helpers); `api/src/main/java/app/topend/api/nutrition/**`; `api/src/main/java/app/topend/api/data/**`; `api/src/main/resources/application.yaml`; `docs/dbml/**`; `web/js/**`, `web/css/kit.css`, `web/privacy.html`, `web/tests/**`.
- **Reuse** — Energy recorded on a day (`ActivityEnergyPort.java:10`): follow for the planned day type. The AI call with its round meter and the removal of thinking (`ExtractionAgent.java:113`): move to a shared package. Every `Records` bean is exported and erased (`Records.java:13`): follow. The step an erase tells a feature of (`EraseSteps.java`): follow to end a running request. Goals and habits with their results (`StandingsUseCase.java`): use as they are. The order of goals (`OrderStore.java`): follow for rules.
- **Debt** — `None.`
- **Verdict** — `placed`

---

## Planning Contract

Product Contract unchanged: every requirement is the approved folder's, word for word; R189 is marked as proved after the merge.

### Architecture decisions

- AD1. Planning is a module of its own; it reads goals, nutrition and sleep and training, and never medication, care or dependency tracking (`docs/adr/0025-planning-is-its-own-module-and-never-reads-care.md`)
- AD2. A plan is a saved request the service works on by itself, and code checks the rules (`docs/adr/0026-a-plan-is-a-saved-request-checked-in-code.md`)
- AD3. On OpenAI, meals and plans each name their own model (`docs/adr/0027-openai-model-per-feature.md`)
- AD4. A confirmed plan sets the day type before the week in Settings does (`docs/adr/0028-a-confirmed-plan-sets-the-day-type.md`)

### Key Technical Decisions

- KTD1. **Stores.** `planning` has four collections, all in the encrypted database and all `Records` beans of the new part `plans`: `plan_rules` (append-only rule versions), `plan_rule_order` (one record), `plan_requests` (saved when asked, set once more when it ends) and `training_plan_versions` (append-only, export kind `trainingPlanVersions`). `plan_versions`, `planVersions`, `PlansService` and `PlansController` belong to `care`: no collection, export kind or bean of `planning` takes such a name. A plan version holds `planId`, `after`, its action (`propose`, `edit`, `confirm`, `change`, `reject`, `remove`), kind (`week`, `day`), the local date and zone it was saved in, its days with sessions, for a day plan the reason it differs from the week plan (at most 160 characters, R180), the rules as checked and as guidance, the overridden rules with their time, what it was built from and how it was made (model, seconds, tokens, answers). A goal or habit stands in it as an id.
- KTD2. **What is confirmed for a date is worked out on read.** The last `confirm`, `change` or `remove` that names the date sets it, whatever its kind, and these three may name only dates from their own save date on. A `propose` or `edit` may still hold a day that is over: before a check, an edit or a confirm the service drops such days and takes what is confirmed for them as the days around. A `change` keeps only the days whose sessions differ from what is confirmed. So one date has one confirmed plan (R180), a day that is over keeps its plan (R181), and an erase takes everything back to Settings.
- KTD3. **`RuleCheck` is a pure function** over the days of a plan, the confirmed days around them and what stood there before. `broken`, `windowOf` and `ruleText` in `docs/design/kit/step6/data.js` and `overridden` in its `plan.js` are the reference; the R-lines win where the two differ. The web holds no second copy: it asks `POST /planning/check`.
- KTD4. **Two tokens guard a save.** `after` is the last version of this plan the device saw; `seen` is the last version that set one of its days. Either one out of date answers 409 `changed` with the time. A rule's version works the same way; the order follows the goals list, where the last one saved stands. A confirm names the rules the owner saw as broken; another break answers 422 `broken` with the list, so nothing is overridden unseen (R83). A `change` keeps each earlier override with its first time for as long as the plan, checked without what stood there before, still breaks that rule.
- KTD5. **The request.** `POST /planning/requests` saves and answers at once; the writer runs outside the web request on `boundedElastic`. Asking and ending a request pass the gate of KTD6, which runs one write at a time: a running request of the kind is answered in place of a second one, also to another device. Spring AI reads repeats and time limit only when a chat model is built, so each plan adapter builds its own, with no repeats and 60 seconds, and holds it inside the adapter; it is no bean, and meals keep the configured one. An answer may take 60 seconds and the request five minutes; it ends as `written`, `rule`, `part`, `silent`, `slow`, `restart` or `erased`. Any other failure of the writer ends it as `silent`. At start-up every request still running ends as `restart`, without holding up or failing the start. A request older than five minutes that still runs is ended as `slow` by the next read or ask, and its writer can save nothing more.
- KTD6. **An erase ends a running request.** An `EraseSteps` bean of the part `plans`, which also hears `all`, closes the gate before the erase; a save of a proposal passes the gate, so a late answer is dropped (R185). `SyncGate` in `wearable` is the pattern.
- KTD7. **What is sent is built in one place.** `PlanRecords` holds only the fields R163 allows, and the text for the AI is made from it alone. A goal or habit with a `Measure.plan` is taken out before anything else reads it; the app learns only that there is one (R162). The confirmed plan goes along as date, kind, start, length, effort and label; a reason the AI wrote earlier is never sent again, because it can name an erased record. Goals and habits go to the AI under short labels (`g1`, `h1`), and an unknown label in an answer counts as not complete. Spans: 14 days of nights and food, 28 of activities and weigh-ins.
- KTD8. **The answer.** Structured output, no tools. Today's sessions that stay (R175) are not asked for; the service adds them. A day plan whose sessions differ from today's confirmed ones must bring the reason for the whole day; without it the answer is not complete. A session outside the limits of R161 counts as not complete; a longer reason is cut at a word.
- KTD9. **Shared AI helpers** (`RoundMeter`, `Round`, the removal of thinking) move to `app.topend.api.ai`, which knows no feature. Meals and plans each have a Claude and an OpenAI adapter behind their own port, chosen by `spring.ai.default`. On OpenAI meals use `gpt-6-luna` with `reasoning_effort: none` and `max_completion_tokens`, plans `gpt-6.1-terra` without a temperature, and both send `store: false`.
- KTD10. **The day type from a plan** reaches `nutrition` through a port beside `ActivityEnergyPort` that answers a range of dates with one read. `DayTarget` gets the source of its day type (`plan` or `settings`). `planning` implements the port on its stores only, so no bean needs the other in a circle.
- KTD11. **Fixtures are the contract.** `web/tests/fixtures/plan-rules.json` and `plans.json` hold every state the drawing shows; a service test compares the fields of real answers with them, and the browser tests answer from them. Every value is invented.
- KTD12. **The web keeps nothing of a plan on the device.** `plans.js` holds what was read in memory, for Body and Today alike, asks again every three seconds while a plan is written and the screen is visible, and drops all of it on sign-out, erase and undo. A result asked before a change does not overwrite what came after it.
- KTD13. **Text written by the AI is data:** it is escaped, never read as markup or as an instruction. No markup carries a `style` attribute (`SecurityConfig.java:36`), also where the drawing has one; values go through `data-v` and `applyVars`.

### Addresses

Under `/api`, for the signed-in owner only, with the CSRF header for every change. Without a profile they answer 409 `noZone`; a refused field 422 `{code}`; a repeated id 200 in place of 201; an unknown thing 404.

| Address | Does |
|---|---|
| `GET /planning` | `today`, `zone`; `aims` (names and ids of active goals and habits that may be sent, and `hidden` when others exist); the days from Monday of this week to Sunday of next week with type, sessions, plan and what was recorded; the waiting proposal, the running request and the last outcome of each kind; for each plan shown its model, seconds, answers, sources, the reason of a day plan, rules checked, guidance and overridden rules |
| `POST /planning/requests` | `id`, `kind` (`week`, `day`), `of` (`this`, `next`); 202, or 200 with the running one; 422 `noAim` or `onlyHidden` |
| `POST /planning/check` | the days of a plan or an edit; answers the broken rules with the dates concerned |
| `POST /planning/plans/{id}/versions` | `id`, `after`, `seen`, `action` (`edit`, `confirm`, `change`, `reject`, `remove`), `days`, `broken` |
| `GET /planning/rules` | the rules in order, with their texts and version ids |
| `POST /planning/rules`, `POST /planning/rules/{id}/versions`, `DELETE /planning/rules/{id}?versionId=` | make, change, remove |
| `PUT /planning/rules/order` | the ids in their order |

### High-Level Technical Design

```mermaid
flowchart TB
  A[App] -->|asks| R[plan request]
  R --> W[writer]
  S[goals, food, sleep and training] --> L[only what R163 allows]
  L --> W
  W --> AI[AI provider]
  AI --> K[rule check in code]
  K -->|broken, up to 3 times| W
  K --> P[proposal]
  P -->|owner confirms| C[confirmed days]
  C --> T[food targets]
```

### Assumptions

- 14 and 28 days of records are enough for a plan, and 60 seconds and five minutes are long enough to write one; neither was tried on real records.
- The last outcome of a request is shown until the next request of its kind, and at most until the day it was asked is over.
- Reading three seconds apart is often enough while a plan is written.
- A rule in the owner's own words goes to the AI as typed, a medicine's name in it too; the approved form says beside the field that the AI reads it.
- What stays in a plan follows the time of asking, as R175 says: a session of today that starts after that and before the confirm is replaced when the proposal does not hold it. The proposal shows this before the owner confirms.
- `gpt-6-luna` and `gpt-6.1-terra` accept the settings of KTD9; this was read in OpenAI's documents, not run.

---

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | OpenAI for meals again, and an outlet for a planned day type | `api/src/main/java/app/topend/api/ai/**`, `api/src/test/java/app/topend/api/ai/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/main/resources/application.yaml`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/goals/World.java`, `api/src/test/java/app/topend/api/goals/StandingsServiceTest.java`, `docs/dbml/targets.dbml` | none | 45–70 |
| U2 | The rules a plan must keep | `api/src/main/java/app/topend/api/planning/domain/**`, `api/src/test/java/app/topend/api/planning/domain/**` | none | 55–75 |
| U3 | Rules and plans, saved with every version | `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/deployment/**`, `api/src/main/java/app/topend/api/nutrition/application/TargetsService.java`, `api/src/test/java/app/topend/api/nutrition/TargetsServiceTest.java`, `api/src/test/java/app/topend/api/care/CareModuleTest.java`, `api/src/test/java/app/topend/api/dependency/DependencyModuleTest.java`, `api/src/test/java/app/topend/api/goals/GoalsOverRecordsTest.java`, `docs/dbml/planning.dbml`, `web/tests/fixtures/erases.json`, `web/tests/fixtures/plan-rules.json` | U1, U2 | 65–80 |
| U4 | What a plan is built from | `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/goals/GoalsModuleTest.java`, `api/src/test/java/app/topend/api/wearable/WearableModuleTest.java`, `api/src/test/java/app/topend/api/nutrition/NutritionModuleTest.java`, `web/tests/fixtures/plans.json` | U3 | 50–75 |
| U5 | The AI writes, the code checks | `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/main/java/app/topend/api/ai/**`, `api/src/test/java/app/topend/api/ai/**`, `api/src/main/resources/application.yaml` | U4 | 60–80 |
| U6 | Plan rules in Body | `web/js/rules.js`, `web/js/shell.js`, `web/js/app.js`, `web/js/sleep.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/rules.spec.js`, `web/tests/shell.spec.js`, `web/tests/sleep.spec.js`, `tests/d2-plan-rules.browser.mjs` | U3 | 50–75 |
| U7 | Nutrition, Settings, erase, privacy page and More | `web/js/nutrition.js`, `web/js/settings.js`, `web/js/shell.js`, `web/css/kit.css`, `web/privacy.html`, `web/tests/nutrition.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/shell.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/database-steps.spec.js`, `web/tests/backup.spec.js`, `tests/d5-nutrition.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs` | U1, U3 | 45–70 |
| U8 | The week plan in Body | `web/js/plans.js`, `web/js/week.js`, `web/js/sleep.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/week.spec.js`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `tests/d1-week-plan.browser.mjs`, `tests/d1-sleep.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs` | U4, U6 | 65–80 |
| U9 | Change the sessions of a plan | `web/js/plan-form.js`, `web/js/plans.js`, `web/js/week.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/plan-form.spec.js`, `web/tests/shell.spec.js`, `tests/d1-week-plan.browser.mjs` | U8 | 45–65 |
| U10 | Plan my day, on Today | `web/js/day-plan.js`, `web/js/today.js`, `web/js/plans.js`, `web/js/plan-form.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/day-plan.spec.js`, `web/tests/today.spec.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `web/tests/weigh.spec.js`, `web/tests/care.spec.js`, `tests/d3-day-plan.browser.mjs`, `tests/d1-today.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs` | U7, U9 | 60–80 |

U7 can run beside U6, U8 or U9, and they write the shared files `web/css/kit.css`, `web/js/shell.js` and `web/tests/shell.spec.js`; the scheduler puts one after the other. U5 has no file in common with U8 and U9 and can run beside them.

### U1. OpenAI for meals again, and an outlet for a planned day type

- **Goal:** Meals work on a model OpenAI serves, the AI helpers are free for a second feature, and a food target can take its day type from outside Settings.
- **Turns:** 45–70.
- **Requirements:** R181, R189.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/ai/**`, `api/src/test/java/app/topend/api/ai/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/main/resources/application.yaml`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/goals/World.java`, `api/src/test/java/app/topend/api/goals/StandingsServiceTest.java`, `docs/dbml/targets.dbml`
- **Approach:**
  1. Move the helpers of `ExtractionAgent` to `app.topend.api.ai` without a change of behaviour (KTD9).
  2. Set the OpenAI model for meals and its request settings.
  3. Add the port for the planned day type and the source on `DayTarget` (KTD10). While no bean fills the port, every day follows Settings.
- **Files outside Placement:** the tests of `wearable` and `goals` build `TargetsService` and `DayTarget` by hand.
- **Patterns to follow:** `ActivityEnergyPort` with `RecordedTraining`; `ExtractionAgentTextTest` for a check of the request.
- **Test scenarios:**
  - Meals on both providers give the same proposals and the same numbers in the log as before the move.
  - The request to OpenAI for a meal names `gpt-6-luna`, turns reasoning off, asks not to save the answer and holds no setting the model refuses.
  - A range where the port names Hard, Easy and Rest for some dates uses those types there and the week in Settings for the others, and each target says which.
  - A year of targets without a planned day is the same before and after this unit.
  - A range of 366 days asks the port once.
  - Recorded energy still counts beside a planned day type by the rule of R87.
  - A test fails when `app.topend.api.ai` depends on a feature.
- **Verification:** `(cd api && ./mvnw -B verify)` is green.

### U2. The rules a plan must keep

- **Goal:** Given sessions, rules and the confirmed days around them, the domain says what is broken, what is confirmed for a date and what stays.
- **Turns:** 55–75.
- **Requirements:** R49, R50, R51, R83, R161, R168, R170, R171, R173, R175, R176, R180.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/planning/domain/**`, `api/src/test/java/app/topend/api/planning/domain/**`
- **Approach:** Plain records and pure functions, tested without a database and without Spring: sessions and day types, the four rule types, `RuleCheck` (KTD3), the check that an answer is complete (R168), the confirmed days (KTD2), the overrides that stay (KTD4) and the sessions that stay (R175).
- **Patterns to follow:** `broken`, `windowOf`, `ruleText` and `typeOf` in `docs/design/kit/step6/data.js`; the pure rules in `goals`' domain.
- **Test scenarios:**
  - Covers AE8, AE21, AE26 and AE27.
  - Each of the four types is kept and broken at its limit: hard on Sunday and Monday, exactly the largest number and one more, exactly the least rest and one less, a session that ends when a window starts and one that starts a minute before it ends.
  - A window from 21:00 to 07:00 on Friday covers Saturday 06:30 and not Friday 06:30.
  - The least number of rest days is taken in proportion to the covered days and rounded down; the largest number of sessions is not.
  - A rule the owner overrode on Tuesday does not refuse a plan for Thursday; a plan that makes the same break worse does fail it.
  - With two broken rules the first in the owner's order is named first.
  - An answer is not complete when it lacks a day, names an unknown goal, has four sessions on a day, starts before the time of asking or runs past midnight; one that ends at midnight is complete.
  - On the nights the clock changes, a session's length and a window are checked by the clock on the wall.
  - The last confirm, change or removal sets a date, for a day plan inside a week plan and the other way round; a version changes no date before its save date.
  - A plan proposed on Thursday for Thursday to Sunday and confirmed on Friday sets Friday to Sunday only, and names two hard days in a row when the confirmed Thursday was hard and the proposed one was rest.
  - After a confirmed day plan, a change of Saturday in the week plan leaves today set by the day plan.
  - After a Friday session that overrides a window, a change of Saturday alone keeps the override with its first time; moving the Friday session out of the window ends it.
  - A session confirmed for 07:00 stays when a plan is asked for at 19:00, counts in the day type, and is not checked again as a new one.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and the domain depends on no framework.

### U3. Rules and plans, saved with every version

- **Goal:** Rules and plans can be saved, confirmed, changed, rejected and removed, and they are part of the export, the erase and the food targets.
- **Turns:** 65–80.
- **Requirements:** R49, R52, R83, R172, R174, R175, R176, R177, R178, R180, R181, R185, R186.
- **Dependencies:** U1, U2
- **Files:** `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/deployment/**`, `api/src/main/java/app/topend/api/nutrition/application/TargetsService.java`, `api/src/test/java/app/topend/api/nutrition/TargetsServiceTest.java`, `api/src/test/java/app/topend/api/care/CareModuleTest.java`, `api/src/test/java/app/topend/api/dependency/DependencyModuleTest.java`, `api/src/test/java/app/topend/api/goals/GoalsOverRecordsTest.java`, `docs/dbml/planning.dbml`, `web/tests/fixtures/erases.json`, `web/tests/fixtures/plan-rules.json`
- **Approach:**
  1. The four stores with their `Records` beans and the part `plans` (KTD1).
  2. The addresses for rules, versions and the check, with both tokens (KTD4).
  3. The adapter that answers the planned day type (KTD10); the port is then always filled.
- **Files outside Placement:** the tests of `care`, `dependency` and `deployment` hold rules and lists that must learn of `planning`; `GoalsOverRecordsTest` wires `TargetsService` by hand and must import the adapter for the planned day type.
- **Patterns to follow:** `MongoRecords`, `MongoOrderStore` and `Recording` in `goals`; `RecordedTraining` in `wearable`.
- **Test scenarios:**
  - Covers AE22, AE23 and AE24.
  - Making, changing, ordering and removing a rule keeps every version in the export; a saved plan still shows the rule as it was when checked.
  - Confirming a week on Wednesday replaces Wednesday to Sunday and leaves Monday and Tuesday; the replaced version stays in the export.
  - Changing, replacing and removing a plan leaves the food target of every day that is over as it was.
  - A confirm with a broken rule the device did not name is refused with the list; named, it is saved with the rule and the time.
  - Two devices confirm, change or remove at once: one is saved, the other is refused with the time, for a week plan, for a day plan inside it and for a rule.
  - A plan proposed yesterday can be edited and confirmed today, and the saved version holds no day that is over.
  - The same id sent twice saves once.
  - An unconfirmed plan is gone from the answers after its last day, after a rejection and after a newer one of its kind.
  - An erase of "Plans and rules" gives every day its type from Settings, past days too, and an undo brings all of it back; an erase of "Everything" holds the four collections, and an erase of plans leaves every medication, supplement and routine plan as it was.
  - A backup is restored with rules, requests and plans in it.
  - A test fails when a collection of `planning` belongs to no part, and when `care` or `dependency` is used by `planning`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green.

### U4. What a plan is built from

- **Goal:** The service reads the records R163 allows and no other, and one address answers everything both plan screens show.
- **Turns:** 50–75.
- **Requirements:** R48, R75, R162, R163, R165, R182, R186.
- **Dependencies:** U3
- **Files:** `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/goals/GoalsModuleTest.java`, `api/src/test/java/app/topend/api/wearable/WearableModuleTest.java`, `api/src/test/java/app/topend/api/nutrition/NutritionModuleTest.java`, `web/tests/fixtures/plans.json`
- **Approach:**
  1. One outgoing adapter each for `goals`, `nutrition` and `wearable`, and `PlanRecords` with its text for the AI (KTD7).
  2. `GET /planning` with aims, days, what was recorded, proposals, requests and outcomes.
  3. `plans.json` with every state of D1 and D3, compared with real answers (KTD11).
- **Files outside Placement:** the module tests of `goals` and `wearable` hold who may read them (ADR 0025).
- **Patterns to follow:** `WatchValues`, `WeighInValues` and `MealValues` in `goals`; `StandingsUseCase.overview()` as it is.
- **Test scenarios:**
  - Covers AE20: a full set of invented records, with a goal and a habit measured by a medication, a routine, marks, a track with uses and named meals, gives a text that holds none of their names.
  - The text holds goals and habits with results, weigh-ins, nights, activities, food totals and targets, day types, fasting windows, rules with guidance and the confirmed plan, and no age, sex or height.
  - A confirmed plan whose reasons name an erased goal and a night gives a text that holds neither.
  - Nights and food reach back 14 days, activities and weigh-ins 28, by the profile's zone.
  - With no goal and no habit the answer says so; with only hidden ones it says that; with one that may be sent, both the visible and `hidden` are answered.
  - The sources name each kind with its days and number, and 0 for a kind without records.
  - A removed and an erased goal are answered as no longer there, without a name.
  - A day that is over and complete without an activity answers "nothing recorded"; one whose data are not complete, or without a watch, answers "nothing yet".
  - A test fails when another module than `planning` uses `goals`, or another than `goals` and `planning` uses `wearable`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green.

### U5. The AI writes, the code checks

- **Goal:** A saved request becomes a plan that keeps the rules, or a clear reason why there is none.
- **Turns:** 60–80.
- **Requirements:** R48, R50, R51, R75, R160, R161, R162, R166, R167, R168, R169, R173, R175, R180, R185, R188, R189.
- **Dependencies:** U4
- **Files:** `api/src/main/java/app/topend/api/planning/**`, `api/src/test/java/app/topend/api/planning/**`, `api/src/main/java/app/topend/api/ai/**`, `api/src/test/java/app/topend/api/ai/**`, `api/src/main/resources/application.yaml`
- **Approach:**
  1. `PlanWriter` and the life of a request (KTD5), with the gate for an erase (KTD6).
  2. A Claude and an OpenAI adapter with structured output (KTD8, KTD9), and instructions that forbid medicines, doses and medical advice (R19).
  3. In `application.yaml`, the log level `error` for `AnthropicChatModel` and `OpenAiChatModel` of Spring AI: at `warn` they write the whole request into the log when an answer is empty.
  4. An opt-in test, `PlanWriterIT`, that writes one plan with invented records on the provider whose key is set.
- **Patterns to follow:** `AnthropicExtractionAdapter`, `OpenAiExtractionAdapter`, `ExtractionAgentIT`, `SyncGate`, `FirstMealWarmUp`; `docs/solutions/` on thinking read as the answer and on token counts of a tool loop.
- **Test scenarios:**
  - Covers AE8, AE12 and AE25.
  - A first answer with two hard days in a row is sent back with the rule and its days named; the second is saved, and the request counts two answers.
  - Four broken answers end the request with the first rule in the owner's order, and no address ever answers one of those plans.
  - An answer that is not complete uses up one rewrite and ends as `part` after four; a mix of both kinds names the last one's reason.
  - An answer after 61 seconds ends the request as `slow`, a request of more than five minutes too, and a provider error as `silent`; none is tried again by itself: a provider that answers 500 gets exactly one HTTP call for a plan.
  - Two devices ask for a week at once: one request runs and both get it. A week and a day may run together.
  - A restart ends a running request as `restart`, and the owner can ask again at once.
  - The write that ends a request fails: after five minutes the state says `slow`, and a new request starts without a restart.
  - A day plan that replaces a hard session by a rest day is saved and answered with its reason; without the reason it is not complete.
  - An erase of plans or of everything while an answer is awaited ends the request, and the late answer saves nothing, also after an undo.
  - A new week plan written at 19:00 holds today's 07:00 session and asks the AI for no session before 19:00.
  - A goal removed while the plan is written makes the answer that names it not complete.
  - The log of a full run, one that failed on a rule and one that failed on the provider holds numbers and a rule type, and no name, reason or answer; the same holds when Claude answers without content and OpenAI without choices, tested with the real chat model classes against a local server.
  - The request to OpenAI for a plan names `gpt-6.1-terra`, asks not to save the answer and holds no temperature and no tools.
- **Verification:** `(cd api && ./mvnw -B verify)` is green; `PlanWriterIT` is skipped without a key.

### U6. Plan rules in Body

- **Goal:** The owner makes, changes, orders and removes plan rules.
- **Turns:** 50–75.
- **Requirements:** R49, R170, R172, R178, R187.
- **Dependencies:** U3
- **Design:** D2
- **Files:** `web/js/rules.js`, `web/js/shell.js`, `web/js/app.js`, `web/js/sleep.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/rules.spec.js`, `web/tests/shell.spec.js`, `web/tests/sleep.spec.js`, `tests/d2-plan-rules.browser.mjs`
- **Approach:** A view of its own under Body with the list and one form for the five kinds, against `rules.js` of the drawing; `plans.css` of the drawing goes into `kit.css` as far as this screen needs it.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `goal-forms.js` with `connect`; the order controls in `goals.js`; `dialogs` in `log.js`.
- **Test scenarios:**
  - List: `rules`, `rules-none`, `rules-noguide`, `rules-nocheck`, `rules-order`.
  - Form: `rule-new`, `rule-hard`, `rule-rest`, `rule-most`, `rule-window`, `rule-text`, `rule-change`, `rule-remove`.
  - Refused: `rule-most-zero`, `rule-rest-seven`, `rule-rest-empty`, `rule-window-same`, `rule-text-empty`, each beside its field.
  - Limits: `rules-clash`, `rules-loading`, `rules-failed`, `rules-offline`.
  - A window over midnight says to which weekday it belongs.
  - The order is changed with the keyboard, and focus stays on the moved rule.
  - A rule changed on another device is shown as it is now, and what was typed is not saved over it.
  - Signing out and an erase leave nothing of the rules in memory.
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d2-plan-rules.browser.mjs` finds no difference side by side with the drawing at 375, 1440 and 2550 px, dark and light.

### U7. Nutrition, Settings, erase, privacy page and More

- **Goal:** Every screen that speaks of day types, of what the AI receives or of the parts to erase tells the truth of this release.
- **Turns:** 45–70.
- **Requirements:** R164, R181, R185.
- **Dependencies:** U1, U3
- **Design:** D4
- **Files:** `web/js/nutrition.js`, `web/js/settings.js`, `web/js/shell.js`, `web/css/kit.css`, `web/privacy.html`, `web/tests/nutrition.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/shell.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/database-steps.spec.js`, `web/tests/backup.spec.js`, `tests/d5-nutrition.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs`
- **Approach:** The source of the day type beside the target, the part "Plans and rules" with its texts, and the texts on what is sent, word for word from `page.js` of the drawing; the sixth step is live in More.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** the parts and texts in `settings.js`.
- **Test scenarios:**
  - `nutrition-plan` and `nutrition-settings`: the day type says "from your plan" or that it comes from Settings.
  - `settings`: the lists of what is sent for a meal, for a plan and never.
  - `erase`, `erase-sure`, `erase-goals`, `erase-all`, `waiting`: the new part, what stays, and that every day follows Settings until the undo.
  - `privacy`: the page names what is sent for a plan, that it is sent only when asked, and what is never sent; no older sentence there or in Settings says otherwise.
  - `more`: six of seven steps are live.
  - An erase of plans and its undo each read the targets again.
- **Verification:** `(cd web && npx playwright test)` is green, and the five checks named in Files find no difference side by side with the drawing at 375, 1440 and 2550 px, dark and light.

### U8. The week plan in Body

- **Goal:** The owner asks for a week, leaves, comes back, and confirms, rejects or removes the plan.
- **Turns:** 65–80.
- **Requirements:** R48, R50, R51, R52, R160, R162, R165, R166, R167, R169, R176, R177, R178, R182, R184, R186, R187.
- **Dependencies:** U4, U6
- **Design:** D1
- **Files:** `web/js/plans.js`, `web/js/week.js`, `web/js/sleep.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/week.spec.js`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `tests/d1-week-plan.browser.mjs`, `tests/d1-sleep.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs`
- **Approach:** `plans.js` reads and holds what both plan screens show (KTD12); `week.js` draws the week, the request, the proposal and the outcomes against `week.js` and `plan.js` of the drawing, above the recorded training.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `goals.js` for a tab with views; `log.js` for a proposal by the AI; `docs/solutions/` on state that outlives what it shows and on focus lost after a redraw.
- **Test scenarios:**
  - The week: `week`, `week-none`, `week-noaim`, `week-careonly`, `week-earlier`, `week-nowatch`, `week-notoday`, `week-norules`, `week-next`, `next`, `week-over`, `week-gone`, `removed`.
  - Asking: `ask`, `ask-first`, `ask-waits`, and what is sent is named before the button.
  - Writing: `writing`, `writing-again`, `writing-back`; leaving and coming back, and a second device, show the same request.
  - The proposal: `proposal-waits`, `proposal`, `proposal-replaces`, `proposal-first`, `proposal-planned`, with model, time, number of answers, sources and both lists of rules.
  - No plan: `no-rule`, `no-part`, `no-answer`, `no-slow`, `no-restart`, each with its reason and a way to try again.
  - Limits: `clash`, `week-loading`, `week-failed`, `week-offline`, `remove`.
  - The web stops asking for the state when the screen is hidden, when the owner leaves and when they sign out.
  - A name or a reason with markup in it is shown as text.
  - Nothing of a plan is in the device's storage or in the service worker's cache.
- **Verification:** `(cd web && npx playwright test)` is green, and the three checks named in Files find no difference side by side with the drawing at 375, 1440 and 2550 px, dark and light.

### U9. Change the sessions of a plan

- **Goal:** The owner adds, changes and removes sessions in a proposal or a confirmed plan and learns which rule that breaks.
- **Turns:** 45–65.
- **Requirements:** R52, R83, R161, R174, R178.
- **Dependencies:** U8
- **Design:** D1
- **Files:** `web/js/plan-form.js`, `web/js/plans.js`, `web/js/week.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/plan-form.spec.js`, `web/tests/shell.spec.js`, `tests/d1-week-plan.browser.mjs`
- **Approach:** One form for a session, used by both plans through `connect`; every change is checked by the service before it can be confirmed (KTD3, KTD4).
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `goal-forms.js`; the form in `plan.js` of the drawing.
- **Test scenarios:**
  - Covers AE24.
  - `edit`, `edit-week`, `edit-open`, `edit-form`, `edit-add`, `edit-errors`, `edit-form-breaks`, `edit-breaks`.
  - A kind over 40 characters, a length outside 5 to 600 minutes, a new or changed start before now for today, an end after midnight and a missing goal are each refused beside the field.
  - A session the owner changed says so and no longer shows the AI's reason.
  - A broken rule is named, and confirming is still possible; the saved plan shows the rule and the time.
  - A plan changed on another device in between is shown, and nothing is saved over it.
  - In a proposal, a session that stays because it started before the time of asking (R175) has no control; in a confirmed plan, a session that already started today can be changed or removed.
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d1-week-plan.browser.mjs` finds no difference side by side with the drawing at 375, 1440 and 2550 px, dark and light.

### U10. Plan my day, on Today

- **Goal:** Today shows its planned sessions, and the owner gets a plan for the rest of the day beside their medication, supplements and routines.
- **Turns:** 60–80.
- **Requirements:** R48, R52, R75, R166, R167, R175, R176, R177, R178, R179, R180, R182, R184, R187.
- **Dependencies:** U7, U9
- **Design:** D3
- **Files:** `web/js/day-plan.js`, `web/js/today.js`, `web/js/plans.js`, `web/js/plan-form.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/day-plan.spec.js`, `web/tests/today.spec.js`, `web/tests/shell.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `web/tests/weigh.spec.js`, `web/tests/care.spec.js`, `tests/d3-day-plan.browser.mjs`, `tests/d1-today.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs`
- **Approach:** The band on Today and the day plan as a view under it, against `day.js` of the drawing. The app joins today's items from the care address it already reads to the sessions by time; the plan itself holds sessions only.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `today.js` for the items of the day; `week.js` for the request and the proposal.
- **Test scenarios:**
  - Covers AE22 and AE27.
  - Today: `today`, `today-rest`, `today-none`, `today-noaim`, `today-careonly`, `today-recorded`, `today-writing`, `today-waits`, `today-confirmed`, `today-loading`, `today-failed`, `today-offline`.
  - The day plan: `day-ask`, `day-writing`, `day`, `day-keeps`, `day-noweek`, `day-rest`, `day-bare`, `day-planned`, `day-confirmed`, `day-change`, `day-remove`, `day-clash`, `day-edit`, `day-breaks`, `day-norule`, `day-noanswer`, `day-nocare`.
  - Items stand at their saved part of the day and time with their dose, have no control in the plan, and an as-needed plan is not listed.
  - A dose changed after the plan was confirmed is shown changed.
  - The change from the week plan is named with its reason; after a confirm Body shows the same session and Nutrition the new target.
  - When the items of the day cannot be read, the sessions still show and the screen says what is missing.
  - When midnight passes while the day plan is on the screen, an unconfirmed one is gone (R176), a confirmed one no longer stands as today's, and the screen offers a new one.
- **Verification:** `(cd web && npx playwright test)` is green, and the four checks named in Files find no difference side by side with the drawing at 375, 1440 and 2550 px, dark and light.

---

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: Chrome; the owner chooses the Google account.
3. After deploy: the session runs a script in the page that gives back only yes or no and counts: Body shows the week plan, Today the day plan, and Nutrition's targets are those of Settings as long as no plan is confirmed. It takes no picture and reads no value. Route: Chrome.
4. After step 3: the session asks the owner before anything is entered or sent, because a plan sends real records to the AI provider. After a yes it makes one invented rule and one invented goal, asks for one plan on Claude, checks with the same kind of script that it can be confirmed and moves today's day type, and removes the plan, the goal and the rule. It starts no erase. Route: the session's question, then Chrome.
5. After step 4 (R189): the session asks the owner for a changed workflow file, because a plan asked for in production is always built from real records. After a yes the live check in `.github/workflows/quality.yml` runs `ExtractionAgentIT` and `PlanWriterIT` once on OpenAI, with invented records and the key of the Production environment; production itself stays on Claude. The session closes issue 22 with the link of the green run. Route: the session's question, then `gh` CLI.
6. After step 5: the session sets this plan's row in the folder to shipped, adds `docs/dbml/planning.dbml` to the `domain_model` row of `CLOCKING.md`, updates the ledgers and lands the article draft, through a documents-only pull request whose merge it asks for because of `CLOCKING.md`. Route: `gh` CLI.

---

## Risks

| Risk | Score | Answer |
|---|---|---|
| A medicine or a track reaches the AI provider | P1×I3 = 3 | `planning` cannot import `care` or `dependency`, measured goals are taken out first (KTD7), and U4 tests the text with a full set of records. |
| A plan that breaks a rule is shown | P1×I3 = 3 | The check is code (KTD3), tested at each limit in U2; U5 tests that no address answers a refused plan. |
| A past food target changes with a plan | P2×I3 = 6 | A version names no date before its save date (KTD2); U3 compares the targets before and after every action. |
| A provider's empty answer puts records into the log | P2×I3 = 6 | The two loggers of the library are silenced for `warn`, tested in U5 with the real classes. |
| A late answer is saved after an erase | P2×I3 = 6 | Every save passes the gate the erase closes (KTD6), tested in U5. |
| The OpenAI models refuse a setting | P2×I2 = 4 | Claude stays the default; step 5 runs both features once in the workflow with invented records, and the names are settings. |
| Most plans need several answers and cost more | P2×I2 = 4 | The rules go along with the first request; each request keeps its tokens and number of answers. |

---

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API | `(cd api && ./mvnw -B verify)` | U1, U2, U3, U4, U5 |
| Web app | `(cd web && npx playwright test)` | U6, U7, U8, U9, U10 |
| Design | `node tests/<name>.browser.mjs` for each check in a unit's Files, side by side with `docs/design/kit/step6/` | U6, U7, U8, U9, U10 |
| Production | the steps under `## Operator steps` | the deploy, one plan on Claude in production, a meal and a plan on OpenAI in the workflow |

---

## Definition of Done

- Every unit's test scenarios pass, and each R-line is met by a unit that cites it.
- Every drawn state of D1 to D4 exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- The text sent for a plan holds only what R163 names, proved by a test with a full set of invented records.
- No real record stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up is gone from the diff.

---

## Tail

One PR from `wave/first-release-step6-plans`.
