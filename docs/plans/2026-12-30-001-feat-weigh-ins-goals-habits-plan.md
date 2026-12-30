---
title: Weigh-ins, Goals and Habits - Plan
type: feat
date: 2026-12-30
topic: weigh-ins-goals-habits
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-30-first-release-step5-goals
execution: code
storm: docs/storms/2026-12-30-first-release-step5-goals
design_manifest: docs/design/2026-12-30-first-release-step5/README.md
---

# Weigh-ins, Goals and Habits - Plan

## Goal Capsule

- **Objective:** The owner logs a weight in seconds and sees, with the evidence, whether each goal is on course and whether each habit held this week.
- **Means:** One weigh-in per date in `nutrition`, and a `goals` module that works every result out when it is read (KTD1, KTD6).
- **Authority:** The approved folder `docs/storms/2026-12-30-first-release-step5-goals/`, then decisions 6, 14, 16 and 39 of `docs/plans/2026-12-13-001-feat-first-release-plan.md`, then this plan.
- **Stop when:** something approved has to change (name the pillar: product, architecture or design), or a past food target changes without a changed weigh-in.
- **Execution profile:** Eight units in five layers. U1 and U2 run together, U5 runs beside U3 and U4, and U7 and U8 share four files.

## Product Contract

### Summary

The first of two plans for step 5. It ships weigh-ins, goals, habits, the Goals tab and Today's habits. Dependency tracking follows in `docs/plans/2026-12-30-002-feat-dependency-tracking-plan.md`, once this one is on production.

### Key Decisions

- **A goal is compared with a straight line from its start to its target** (session-settled: user-directed — chosen over a predicted end date and limits typed per goal: the words stay stable and need no set-up). Governs R42, R132, R133, R134.
- **A habit counts by the week, and its streak counts weeks kept** (session-settled: user-directed — chosen over a rule per habit and days in a row: one bad day does not wipe out weeks). Governs R44, R138, R139.
- **Training the watch did not record is added to the habit by hand** (session-settled: user-directed — chosen over a real training entry with calories and leaving it for later: it must not change the food target). Governs R141.
- **Goals and habits get a tab, dependency tracking sits under More** (session-settled: user-directed — chosen over everything under More and one tab for all three: the private part stays out of sight). Governs R149, R156, R157.

### Requirements

**Weigh-ins**

- R43. The owner shall be able to log body weight, and a goal shall be able to use it as its measure.
- R80. The owner shall be able to set the day type for each weekday, the goal phase and standing fasting windows. The targets of a day shall use the latest weigh-in dated on or before that day, else the earliest one, and shall show that weight and its date.
- R129. The app shall keep one weigh-in per date, let the owner correct or remove it, refuse to remove the only one left, and accept 30 to 300 kg. The weight typed at the first set-up shall count as the weigh-in of its date.
- R130. When a weigh-in for an earlier date changes food targets of past days, the app shall say so when it is saved.

**Goals**

- R41. The owner shall be able to define a goal with a measure, a target value, a deadline and a place in the order of goals. A goal either reaches a number by its deadline or keeps a number within a margin the owner types.
- R42. The app shall show for each goal whether it is ahead, on track, at risk, off track or stalled, with the evidence, or "not enough data yet" where the saved data cannot tell.
- R131. A goal shall be able to use body weight; energy, protein, carbohydrate and fat per day, and the energy against its target; sleep length, bedtime, wake time, sleep score and naps; heart rate variability, resting heart rate and Body Battery on waking; training by kind as sessions, minutes, distance, energy or load; the days a plan or routine was done; or a number of its own with a name and a unit that the owner types.
- R132. The app shall compare the average of the last 14 days with the straight line from the start value to the target, averaged over the days that count; for a training goal it shall use the last 28 days, and for a typed number its latest entry against the line on that entry's date. The start value is the average on the day the goal is made, or typed by the owner where there is none. Within one margin of the line is on track, further in the wanted direction is ahead, one to two margins behind is at risk, and more than two is off track. The margin is the larger of a tenth of the whole change and the smallest useful step of the measure, in the table under Assumptions.
- R133. When a goal at least 28 days old is behind and moved in the last 28 days less than a quarter of what the line asked, the app shall call it stalled instead. The movement is the difference between the 14-day average and the 14-day average 28 days earlier. A goal that keeps a number is never ahead or stalled, and one on a typed number is never stalled.
- R134. The app shall say "not enough data yet" for a weight goal with weigh-ins on fewer than 3 of the last 14 days, for a goal on daily records with values on fewer than 7 of them, and for a typed number with no entry in the last 30 days. After the deadline the app shall say "reached" when the average is at or past the average of the line over the same days, when a kept number is within its margin, or when the last typed number is at or past the target, and "not reached" otherwise. It shall say when the target was reached early.
- R135. When the owner changes a target or a deadline, the app shall draw a new line from that day and the current value, and keep the earlier version.
- R136. The owner shall be able to change the order of goals and habits, finish or stop one, which moves it under Ended, and remove one, which takes it off every screen and keeps it saved until erased.
- R137. If a deadline is not after the start, or the target equals the start of a goal that reaches a number, then the app shall refuse it at that field.

**Habits**

- R44. The owner shall be able to define a habit as a measurable condition over a period.
- R45. Where a habit's condition can be checked from saved data, the app shall check it without the owner ticking it, and shall show "not enough data yet" where the saved data does not cover the period.
- R138. A habit's period shall be the week from Monday to Sunday in the profile's time zone. Its condition is either something that holds on a day, wanted on 1 to 7 days a week, or a weekly total to reach.
- R139. The app shall count a week as kept once its number is reached, as missed once it can no longer be reached, and as "not enough data yet" when it ended with days unknown that could have decided it. The streak shall count kept weeks in a row; a week without enough data shall neither add to it nor break it. The week a habit is made in checks the days before it too and can be kept but not missed; weeks before it do not count. The running week shall show how far it is and how many days are left, and the last four weeks shall stay visible.
- R140. A habit that saved data cannot check shall be ticked by hand for a day, today or an earlier one, and a tick can be cleared. A day that is over without a tick shall count as not done.
- R141. Where a habit is on training and counts sessions or minutes, the owner shall be able to add a session the watch did not record, with its day and minutes. It shall count for that habit only and change no food target. If a session of that kind recorded on the same day arrives later, then the app shall show both and offer to remove the one added by hand.
- R142. If a source of a habit or goal stopped, ended or was erased, then the app shall name that reason in place of a result and count no week as missed for it.
- R143. A change to a habit's condition shall apply from a Monday the owner picks, the next one by default, and weeks before it shall keep the earlier condition.

**Across the step**

- R150. If there is no connection or the service cannot be reached when the owner logs a weight, a tick, a session, a typed number or a use, then the app shall keep it on the device with the time it was made and list it among the unsent entries until it is resent or discarded.
- R151. The app shall include weigh-ins, goals, habits and dependency tracks with every version and entry in the export. It shall erase goals and habits as one part, dependency tracking as another, and weigh-ins with the targets; each erase shall also remove that part's unsent entries from the device.
- R152. If an entry arrives for something that was erased or removed, then the service shall refuse it, and the app shall show it as not accepted, with Discard.
- R153. The service shall send no weigh-in, goal, habit or dependency record to an AI provider in step 5, and the Settings text and the privacy page shall say so for as long as that holds.
- R154. The service shall refuse an entry dated ahead of now. A change of clock or time zone shall not change the time elapsed since a use.
- R155. A goal's status, a habit's weeks and a track's runs shall follow the saved records, so a corrected meal or a night Garmin changed changes them too, and the app shall say on each goal and habit which days it counted.
- R156. The menu shall hold Today, Nutrition, Body, Goals and More, with Body in place of the name Sleep & training. Goals shall show the weight, the goals and the habits; dependency tracking shall be under More.
- R157. Today shall show the habits still to be ticked and those that run this week, let the owner log a weight, and offer a private entry once a track exists.
- R159. When the app is opened without a connection, Today shall show the habits the owner ticks by hand, from the list it last read, under the rules of R96, and shall let the owner tick them, log a weight and log a private entry. That list shall hold neither the name nor the unit of a track. A session and a typed number can be logged without a connection only on a screen that is already open.

### Scope Boundaries

- Of R150 to R157 and R159, the parts about a use, a track or a private entry are built by the second plan. Until then More stays as it is, and Today offers no private entry.

**Deferred for later**

- A weekly maximum in a habit; a maximum per day is in.
- Opening Goals without a connection.
- Training the watch did not record as a real training entry with calories.
- Vitamins and minerals as the measure of a goal.
- Goals and milestones on a dashboard, and a predicted end date (step 7).
- Reminders, the journal, medical records, long-term life goals and any import (decisions 14 and 39).

**Debt found, not part of this plan**

- debt: `web/js/shell.js:29`, `web/js/settings.js:35`, `web/js/onboarding.js:28` — own copies of the escape function that `web/js/log.js:28` exports — one helper — TopEnd

### Acceptance Examples

- AE13. **Covers R132.** Given a goal from 84 kg to 78 kg in twelve weeks, when six weeks have passed and the 14-day average is 1.0 kg above the line's average for those days, then the goal is at risk, because its margin is 0.6 kg.
- AE14. **Covers R139.** Given a habit of 150 g of protein on 5 days a week, when 4 days reached it, 1 day did not and 2 days have no meals, then the week says "not enough data yet" and the streak stays as it was.
- AE15. **Covers R139.** Given the same habit, when 3 days have missed it by Friday, then the week is missed, because 5 days can no longer be reached.
- AE16. **Covers R141.** Given a habit of three yoga sessions a week and two recorded ones, when the owner adds one by hand, then the week is kept and that day's food target is unchanged.
- AE19. **Covers R129, R151.** Given weigh-ins and a weight goal, when the owner erases goals and habits, then the weigh-ins and the food targets stay.
- AE20. **Covers R134.** Given a goal from 84 kg to 78 kg in twelve weeks and a weigh-in on every day exactly on the line, when the deadline has passed, then the goal is reached, although the 14-day average is above 78 kg.
- AE21. **Covers R139.** Given a habit wanted on 5 days a week that is made on a Thursday, when only 4 days hold it, then that week says "not enough data yet" and is not missed.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). Two new modules, `goals` and `dependency`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). `goals` reads `nutrition`, `care` and `wearable`; `dependency` takes only the time zone from `nutrition`; nothing reads either but `data`.
- **Where** — `api/src/main/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/dependency/**` and their tests; `api/src/main/java/app/topend/api/nutrition/**` (weigh-ins); `api/src/main/java/app/topend/api/data/**` (two parts); `docs/dbml/**`; `web/js/**`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`, `web/tests/**`.
- **Reuse** — Body weight of a day (`BodyWeightPort.java:9`): keep the port, give it a new implementation. Every `Records` bean is exported and erased (`Records.java:13`): follow. Record made on a device (`DeviceRecord.java:29`, `DeviceIds.java:8`, `SavedTimes.java:7`): move to a shared package. Zone from the profile (`ProfileOwnerZone.java:13`): follow. Unsent entries (`web/js/pending.js:133`): extend.
- **Debt** — `web/js/shell.js:29`, `web/js/settings.js:35`, `web/js/onboarding.js:28` — own copies of the escape function that `web/js/log.js:28` exports — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD1. Weigh-ins are saved one per date and belong to nutrition; the food targets use the latest one (`docs/adr/0023-weigh-ins-are-saved-one-per-date-in-nutrition.md`)
- AD2. Goals read the other features, dependency tracking stands alone, and statuses and streaks are worked out when they are looked at, never saved (`docs/adr/0024-goals-read-the-other-features-dependency-tracking-stands-alone.md`)

### Key Technical Decisions

- KTD1. A weigh-in is an append-only record in `nutrition`: `id`, `after`, `date`, `kg`, `movedFrom`, `removed`, `madeAt`, `savedAt`, `author`. The counting record of a date is chosen as `DeviceRecord.counting` does. A changed date is one record that carries `movedFrom`, so it takes the new date and frees the old one together.
- KTD2. A weight saved with the profile counts for its `weightDate` only while that date has no weigh-in record, a removal included; of several profile versions of one date the last saved counts. For the days before the earliest date the first saved version of that date counts while the date has only profile versions, as today. A weigh-in made before the earliest live profile version was saved is refused with `gone`, so one kept through an erase of the targets changes nothing. Nothing is copied and no data is migrated. `PUT /nutrition/profile` keeps taking a weight for the first set-up; afterwards the web sends weights only to the weigh-ins.
- KTD3. `BodyWeightPort` stays and answers a range with one read. `TargetsService` reads weigh-ins, setting versions and recorded energy once per range. `DayTarget` keeps its fields.
- KTD4. `DeviceRecord`, `Refused`, `DeviceIds` and `SavedTimes` move from `care` to `app.topend.api.device`, which depends on no feature. A refused entry answers 422 with a code, a repeated one 200 in place of 201, as `care` does.
- KTD5. `goals` keeps goals and habits as versions (create, change, end, remove), their order as one record per list, and ticks, sessions and typed numbers as device records. Every store is a `Records` bean of the new part `goals`. The weigh-ins' store belongs to `targets`.
- KTD6. Statuses, weeks and streaks are pure functions in `goals`' domain over plain series of day and value. `judge`, `weekOf` and `streakOf` in `docs/design/kit/step5/data.js` are the reference for limits and rounding; the R-lines win where the two differ: exactly one margin ahead is on track (R132), where the drawing says ahead.
- KTD7. `goals` has one outgoing adapter per source: weigh-ins, meals with targets, nights with activities, plan marks. An adapter answers a series for a range, and a reason code when its source gives nothing new: `notConnected`, `keyRefused`, `syncStopped`, `planEnded`, `planRemoved` or `erased`. The app words the code. `erased` for meals, plans and weigh-ins comes from `EraseSteps` beans in `goals`: they note an erase of `meals`, `care` or `targets` in a record of the part `goals`, an undo takes the note away, and the reason holds until the source has a record saved since. The nights give their own reason. The adapter for `care` also offers ended and removed plans with their state.
- KTD8. One screen asks each source once, from the earliest day an active goal or habit needs (a habit's first Monday, a goal's start less 42 days) to today. The range has no other limit, because a cut would shorten a streak. The 31-day limit of `care` moves from `DaysService` to `DaysController`.
- KTD9. A day's meals count from the next day on and only with at least one meal; a night counts on the day it ended; training counts once the day is complete, and 0 then. A training goal's average is a week's amount over the last 28 days, a plan's or routine's a week's amount over the last 14. The movement of R133 is taken from 14-day averages for both.
- KTD10. `pending.js` handles marks and uses of `care` and the new kinds `weigh`, `tick`, `number`, `session` with one mechanism: a line per thing, the state before and after, and a repeat under the same id. A table gives each kind its part, so an erase drops only its own lines; this takes the place of `dropCare()`.
- KTD11. The list kept for an opening without connection becomes two, plans and hand habits, each with its own day and the rules of R96. The habits' list holds id, text, the days wanted a week and this week's ticks by date; Today works out the count and the days left from them.
- KTD12. `web/tests/fixtures/weigh-ins.json` and `goals.json` are the contract between service and app: a service test compares the fields of real answers with them, and the browser tests answer from them. Every value is invented.
- KTD13. `goals.js` and its forms keep state in memory only and drop it on sign-out, erase and undo. An answer asked before a change does not overwrite what came after it.
- KTD14. No markup carries a `style` attribute (`SecurityConfig.java:36`), also where the drawing has one; values that vary go through `data-v` and `applyVars`.

### Addresses

Under `/api`, for the signed-in owner only, with the CSRF header for every change. Without a profile they answer 409 `noZone`. A refused field answers 422 `{code}`; an unknown or removed thing 404 on a read and 422 `gone` on an entry.

| Address | Does |
|---|---|
| `GET /nutrition/weigh-ins` | every date's counting weigh-in, newest first: `id`, `date`, `kg`, `only` |
| `POST /nutrition/weigh-ins` | `id`, `after`, `date`, `kg`, `movedFrom`, `ageMs`; the answer's `changed` is a list of ranges `{from, to}` of past days whose food target changed, empty when there are none; `from` is null when every earlier day changed |
| `DELETE /nutrition/weigh-ins/{date}?id=` | 204; 422 `only` for the last one |
| `GET /goals` | `today`, `zone`, the goals and habits in order with their results, and the ended ones |
| `GET /goals/{id}`, `GET /habits/{id}` | one of them with its evidence: series, line, days counted, earlier versions, and `numbers` with their ids for a typed number; for a habit five weeks, `sessions` since last Monday (`id`, `date`, `minutes`, `source`, `both`) and `next` (`from` and the coming condition) |
| `POST /goals`, `POST /goals/{id}/versions`, `POST /goals/{id}/end`, `DELETE /goals/{id}?versionId=` | make, change, finish or stop, remove |
| `POST /habits`, `POST /habits/{id}/versions`, `POST /habits/{id}/end`, `DELETE /habits/{id}?versionId=` | the same for a habit; a version names the Monday it starts |
| `PUT /goals/order`, `PUT /habits/order` | the ids in their order |
| `POST /goals/{id}/numbers`, `POST /habits/{id}/ticks`, `POST /habits/{id}/sessions` | an entry, its change or its removal: `id`, `after`, `about` (the id of the entry changed or removed), `ageMs`, `date` and its value, or `removed`; a session takes `both: true` for Keep both |
| `GET /goals/now?measure&kind&how&plan` | the current average and the days it rests on, for the form's start value |
| `GET /goals/choices` | the training kinds seen, and the plans and routines |
| `GET /habits/today` | the active habits with this week's count and, for one ticked by hand, today's tick |

A goal's result: `status` (`ahead`, `on`, `risk`, `off`, `stalled`, `none`, `early`, `reached`, `not`, `noSource`), `reason`, `now`, `line`, `margin`, `days`, `used`, `need`, `moved`, `asked`. A habit's result: `streak`, `reason` and `weeks`, each with `from`, `state` (`kept`, `missed`, `none`, `run`), `count`, `want`, `left`, `unknown` and seven days (`held`, `not`, `unknown`, `open`).

### High-Level Technical Design

```mermaid
flowchart LR
  WI[weigh-ins] --> TA[food targets]
  subgraph nutrition
    WI
    TA
    ME[meals]
  end
  subgraph goals
    AD[one adapter per source] --> RU[status, weeks, streak]
    DE[goals, habits, entries] --> RU
  end
  WI --> AD
  TA --> AD
  ME --> AD
  WE[wearable: nights, activities] --> AD
  CA[care: plan marks] --> AD
  RU --> SC[Goals tab]
  RU --> TO[Today]
```

### Assumptions

| Measure | Smallest useful step |
|---|---|
| Body weight | 0.5 kg |
| Energy; energy against the target | 100 kcal |
| Protein; fat | 5 g |
| Carbohydrate | 10 g |
| Sleep length; bedtime; wake time | 10 min |
| Naps | 5 min |
| Sleep score; Body Battery on waking | 3 |
| Heart rate variability | 2 ms |
| Resting heart rate | 1 a minute |
| Training, a week | 0.5 session, 10 min, 1 km, 100 kcal or 10 points of load |
| A plan or routine, a week | 0.5 day |
| A typed number | none |

- These steps and the 14-day and 28-day spans have not been tried on real records.
- A fasting day without a meal is left out of the averages.
- An unmarked plan or routine is unknown and not missed, as in step 3 (R94).
- A bedtime is compared as minutes from noon to noon, so 23:50 and 00:10 lie 20 minutes apart.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | Weigh-ins, and targets that use them | `api/src/main/java/app/topend/api/device/**`, `api/src/test/java/app/topend/api/device/**`, `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java`, `api/src/test/java/app/topend/api/data/DataModuleTest.java`, `docs/dbml/nutrition.dbml`, `docs/dbml/targets.dbml`, `web/tests/fixtures/weigh-ins.json` | none | 55–80 |
| U2 | The rules for status, weeks and streaks | `api/src/main/java/app/topend/api/goals/domain/**`, `api/src/test/java/app/topend/api/goals/domain/**` | none | 40–60 |
| U3 | Goals and habits, saved with every version | `api/src/main/java/app/topend/api/goals/**`, `api/src/test/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `docs/dbml/goals.dbml`, `web/tests/fixtures/erases.json` | U1, U2 | 60–80 |
| U4 | Results from the saved records | `api/src/main/java/app/topend/api/goals/**`, `api/src/test/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/goals.json` | U3 | 60–80 |
| U5 | Log a weight, with or without a connection | `web/js/weigh.js`, `web/js/pending.js`, `web/js/today.js`, `web/js/nutrition.js`, `web/js/app.js`, `web/js/log.js`, `web/js/settings.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/weigh.spec.js`, `web/tests/today.spec.js`, `web/tests/nutrition.spec.js`, `web/tests/offline.spec.js`, `web/tests/device.spec.js`, `web/tests/care.spec.js`, `web/tests/erase.spec.js`, `tests/d2-weigh.browser.mjs`, `tests/d5-nutrition.browser.mjs` | U1 | 55–80 |
| U6 | The Goals tab | `web/js/goals.js`, `web/js/shell.js`, `web/js/sleep.js`, `web/js/garmin.js`, `web/js/app.js`, `web/js/pending.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/goals.spec.js`, `web/tests/shell.spec.js`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/erase.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `tests/d1-goals.browser.mjs`, `tests/d1-sleep.browser.mjs`, `tests/d2-shell.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs` | U4, U5 | 65–80 |
| U7 | Set up and change goals and habits | `web/js/goal-forms.js`, `web/js/goals.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/goal-forms.spec.js`, `web/tests/shell.spec.js`, `tests/d2-goal-forms.browser.mjs` | U6 | 60–80 |
| U8 | Habits on Today, Settings and the privacy text | `web/js/today.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/goals.js`, `web/js/shell.js`, `web/css/kit.css`, `web/privacy.html`, `web/tests/today.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/offline.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/shell.spec.js`, `web/tests/fixtures/erases.json`, `tests/d1-today.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs` | U6 | 55–80 |

U7 and U8 can run at once and both write the shared files `web/css/kit.css`, `web/js/goals.js`, `web/js/shell.js` and `web/tests/shell.spec.js`; the scheduler puts one after the other.

### U1. Weigh-ins, and targets that use them

- **Goal:** One weight per date can be saved, moved and removed, and the food targets rest on the latest one.
- **Turns:** 55–80.
- **Requirements:** R43, R80, R129, R130, R150, R151, R152, R153, R154.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/device/**`, `api/src/test/java/app/topend/api/device/**`, `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `api/src/main/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/nutrition/**`, `api/src/test/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/data/EveryCollectionHasAKindTest.java`, `api/src/test/java/app/topend/api/data/DataModuleTest.java`, `docs/dbml/nutrition.dbml`, `docs/dbml/targets.dbml`, `web/tests/fixtures/weigh-ins.json`
- **Approach:**
  1. Move the four helpers (KTD4) without a change of behaviour.
  2. Weigh-ins with their store, addresses and `Records` bean (KTD1, KTD2, KTD5).
  3. The range read of the targets (KTD3); `ProfileBodyWeight` goes.
- **Files outside Placement:** `device` and `care` are the move the Placement asks for under Reuse; `data`'s tests build the stores by hand, and `TrainingTargetScenarios` in `wearable`'s tests builds `ProfileBodyWeight`.
- **Patterns to follow:** `MongoMarkStore` for the store with `Records`; `DaysService.mark` for the entry's checks and the repeated answer.
- **Test scenarios:**
  - Covers AE19 as far as the part goes: the weigh-ins belong to `targets`, not to `goals`.
  - The targets of a year of saved days are the same before and after this unit for a profile with several weight versions, two of them on one date; the days before the earliest weight too, with two differing versions on that date.
  - A weight typed at the set-up is listed as the weigh-in of its date; a weigh-in for that date takes its place, and its removal does not bring the typed one back.
  - A second weigh-in for a date replaces the first, and the export holds both.
  - Moving a weigh-in to a free date frees the old one; moving it to a taken date replaces that one.
  - The only weigh-in is refused with `only`, also when the only one is the profile's.
  - 29.9 and 300.1 kg, a date ahead in the profile's zone, and a time ahead of now are refused; 30 and 300 are taken.
  - A weigh-in ten days back answers the past days it changed, up to the day before the next weigh-in; one dated today answers null.
  - A day before every weigh-in uses the earliest one and names its date.
  - A weigh-in put before every other one, and one moved past another, each answer all the ranges whose targets changed.
  - A weight kept on a device before an erase of the targets and sent after a new set-up is refused with `gone` and changes no target.
  - A test fails when an AI adapter of `nutrition` depends on the weigh-ins.
  - The same `id` sent twice saves once and answers 200; two entries of two devices for one date settle on one.
  - A range of 366 days asks weigh-ins, settings and recorded energy once each.
  - The marks and uses of `care` answer exactly as before the move.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and an architecture test holds that `device` knows no feature.

### U2. The rules for status, weeks and streaks

- **Goal:** Given plain series of day and value, the domain says where a goal stands and which weeks a habit kept.
- **Turns:** 40–60.
- **Requirements:** R42, R45, R132, R133, R134, R135, R138, R139, R140, R142, R143.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/goals/domain/**`, `api/src/test/java/app/topend/api/goals/domain/**`
- **Approach:** The pure functions of KTD6 and KTD9 with the steps under Assumptions, tested without a database and without Spring.
- **Patterns to follow:** `judge`, `weekOf` and `streakOf` in `docs/design/kit/step5/data.js`; the target rules in `nutrition`'s domain.
- **Test scenarios:**
  - Covers AE13, AE14, AE15, AE20 and AE21.
  - Exactly one margin behind is on track, just over it is at risk, exactly two is at risk, just over it is off track; exactly one margin ahead is on track, just over it is ahead; the same in a goal that goes down and one that goes up.
  - A goal of 27 days is never stalled; one of 28 days that moved a quarter of what was asked is not stalled, just under a quarter is.
  - A goal that keeps a number is on track, at risk or off track on either side of it, and never ahead or stalled.
  - A weight goal with 2 of 14 days, a goal on daily records with 6 of 14, and a typed number 31 days old say "not enough data yet"; 3, 7 and 30 days do not.
  - A changed target draws the line from that day and the current average; the version before keeps its own line.
  - A target reached before the deadline says so; a deadline that passed is judged on the 14 days up to it, not on today.
  - Bedtimes of 23:50 and 00:10 average midnight.
  - A week with unknown days that could not have changed it is missed; the same week with enough unknown days says "not enough data yet" and leaves the streak.
  - The week a habit is made in is kept from days before it, or else not judged; a week before it does not count.
  - A habit changed from a Monday judges earlier weeks by the earlier condition.
  - Today without a meal, and today with one, are both still open; yesterday without a meal is unknown.
  - After the deadline a kept number within its margin and a typed number at the target are reached; just outside, they are not.
  - A maximum per day holds at the number and fails just over it.
  - A training goal is judged on 28 days, a plan or routine goal on 14.
- **Verification:** `(cd api && ./mvnw -B verify)` is green.

### U3. Goals and habits, saved with every version

- **Goal:** The service keeps goals, habits, their order and the entries made by hand, and export and erase know them as one part.
- **Turns:** 60–80.
- **Requirements:** R41, R44, R131, R135, R136, R137, R138, R140, R141, R143, R150, R151, R152, R153, R154.
- **Dependencies:** U1, U2
- **Files:** `api/src/main/java/app/topend/api/goals/**`, `api/src/test/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `docs/dbml/goals.dbml`, `web/tests/fixtures/erases.json`
- **Approach:** The definitions, entries and stores of KTD5 with every address of the table that writes. `DataUseCase.Part` gains `goals`, and `Records.Live` gains the names of goals and habits for the question before an undo. A start value sent by the form is saved with its date; U4 fills it where there is data.
- **Patterns to follow:** `PlansService` and `MongoPlanStore` for versions; `ProfileOwnerZone` for the zone; the header comment of `docs/dbml/care.dbml`.
- **Test scenarios:**
  - Each measure of R131 can be saved and read back; a training goal without its kind or its way of counting is refused at that field.
  - A deadline on or before the start, a target equal to the start, a name over 60 or a unit over 20 characters is refused with that field's code.
  - The measure and the type of a goal cannot be changed; target, deadline, margin and name can, and the earlier version stays.
  - A habit version starts on a Monday; another day is refused, and so is one before this week.
  - A changed order is kept; an order that misses or repeats an id is refused, and one sent after a removal elsewhere keeps the rest.
  - End and remove take a goal off the active list; removed ones stay in the export.
  - A tick set, cleared and set again on one day counts as set; a tick on a habit that saved data checks is refused.
  - A session of 0 or 601 minutes, and one for a habit that counts distance, energy or load, is refused.
  - An entry for a removed or erased goal or habit answers 422 `gone`; one dated ahead is refused; a repeated one answers 200.
  - An erase of `goals` empties its collections alone, the weigh-ins stay, and the undo brings them back.
  - `GoalsModuleTest` fails when a class of the module reaches an AI provider, or when a module other than `data`'s ports knows `goals`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and `EveryCollectionHasAKindTest` names each new collection.

### U4. Results from the saved records

- **Goal:** The service says for each goal and habit where it stands and which days it counted, from the records as they are now.
- **Turns:** 60–80.
- **Requirements:** R42, R43, R45, R131, R132, R133, R134, R135, R138, R139, R140, R141, R142, R143, R155.
- **Dependencies:** U3
- **Files:** `api/src/main/java/app/topend/api/goals/**`, `api/src/test/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/care/**`, `api/src/test/java/app/topend/api/care/**`, `api/src/main/java/app/topend/api/wearable/**`, `api/src/test/java/app/topend/api/wearable/**`, `web/tests/fixtures/goals.json`
- **Approach:** The adapters of KTD7 with the range of KTD8 feed the rules of U2, then every address of the table that reads.
- **Files outside Placement:** `care` gives up its 31-day check (KTD8); `wearable` says why its sync stopped, and `WearableModuleTest` allows `goals` alone (AD2).
- **Patterns to follow:** `RecordedTraining` as an adapter between modules; `TargetsUseCase` for a range.
- **Test scenarios:**
  - Covers AE16; one goal and one habit of each source give the status and weeks that U2 gives for the same series.
  - A session by hand and a recorded one on one day are both in the answer, both count until one is removed, and the day's food target is the same before and after; the added one changes neither another habit of the same kind nor a training goal.
  - A key that Garmin refuses, a plan that ended and an erased source each give their reason, and no week is missed for them; an undo, or a record saved since the erase, ends the reason `erased`.
  - A corrected meal and a night that Garmin changed change the next answer.
  - The week around the change of clocks has seven days; a change of the profile's zone moves "today".
  - A counting test finds each source asked once for a screen with five goals and five habits; three years of records answer within one second against the test database.
  - The fields of the real answers equal those of `goals.json`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green.

### U5. Log a weight, with or without a connection

- **Goal:** The owner logs, corrects and removes a weight from Today and Nutrition, and it waits on the device when it cannot be sent.
- **Turns:** 55–80.
- **Requirements:** R43, R80, R129, R130, R150, R151, R152, R157, R159.
- **Dependencies:** U1
- **Design: D2, D4**
- **Files:** `web/js/weigh.js`, `web/js/pending.js`, `web/js/today.js`, `web/js/nutrition.js`, `web/js/app.js`, `web/js/log.js`, `web/js/settings.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/weigh.spec.js`, `web/tests/today.spec.js`, `web/tests/nutrition.spec.js`, `web/tests/offline.spec.js`, `web/tests/device.spec.js`, `web/tests/care.spec.js`, `web/tests/erase.spec.js`, `tests/d2-weigh.browser.mjs`, `tests/d5-nutrition.browser.mjs`
- **Approach:**
  1. The one mechanism of KTD10; stored lines of earlier versions stay readable, and Settings drops the lines of the part that was erased.
  2. `weigh.js` holds the sheet, its messages and the send; Today's Log section and Nutrition's weight line open it.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `deliver`, `took` and `settle` in `web/js/today.js`; `docs/solutions/` on answers that are older than a change and on the kit's hidden parts.
- **Test scenarios:**
  - `weigh`: the sheet opens on today with an empty field and saves.
  - `weigh-taken`: a date with a weight says that saving replaces it.
  - `weigh-past`: an earlier date says which past food targets change, and the message after saving names the days the service answered.
  - `weigh-errors`: an empty, a too low and a too high weight and a date ahead are named at their fields.
  - `weigh-remove`: removing asks once; `weigh-only`: the only one offers no removal and says why.
  - `nutrition`: the line names the weight and its date and opens the sheet.
  - Without a connection a weight is kept, listed on Today with its time, and sent once when the connection is back; two for one date leave one line.
  - A refused weight shows its reason and Discard.
  - An erase of the targets drops waiting weights and leaves waiting marks; an erase of medication and care does the opposite.
  - A mark and a use of `care` kept by the version before this one are still sent.
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d2-weigh.browser.mjs` and `node tests/d5-nutrition.browser.mjs` pass side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

### U6. The Goals tab

- **Goal:** The owner reads the weight, every goal and every habit with its evidence on a tab of its own.
- **Turns:** 65–80.
- **Requirements:** R42, R43, R45, R135, R136, R139, R140, R141, R142, R143, R150, R152, R155, R156.
- **Dependencies:** U4, U5
- **Design: D1, D4**
- **Files:** `web/js/goals.js`, `web/js/shell.js`, `web/js/sleep.js`, `web/js/garmin.js`, `web/js/app.js`, `web/js/pending.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/goals.spec.js`, `web/tests/shell.spec.js`, `web/tests/sleep.spec.js`, `web/tests/garmin.spec.js`, `web/tests/erase.spec.js`, `web/tests/layout.spec.js`, `web/tests/offline.spec.js`, `tests/d1-goals.browser.mjs`, `tests/d1-sleep.browser.mjs`, `tests/d2-shell.browser.mjs`, `tests/d1-laptop-layouts.browser.mjs`
- **Approach:** `goals.js` words the service's results and works none out. The menu holds the five parts of R156, and "Sleep & training" becomes "Body" there and in its title; the part to erase keeps the name "Sleep and training". The styles come from `docs/design/kit/step5/goals.css`, without those of `track.js`.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `sleep.js` for a tab with its own reads and failures; `docs/solutions/` on state that outlives what it shows.
- **Test scenarios:**
  - `goals`, `empty`, `ended`, `weighins`: the list, the first visit with its two offers, the ended ones, and every weigh-in with Change.
  - `order`: Up and Down change the order, by keyboard too, and the focus stays on the moved one.
  - `goal`, `goal-ahead`, `goal-risk`, `goal-off`, `goal-stalled`, `goal-nodata`: each status with its word, sentence, figures and days counted; the word never rests on colour alone.
  - `goal-keep`, `goal-own`, `goal-own-old`: a kept number, a typed number, and one with an entry over 30 days old.
  - `goal-reached`, `goal-notreached`, `goal-changed`: after the deadline, and after a change with the earlier line named.
  - `goal-source`, `habit-source`: the reason in place of a result, with Open Settings where it helps.
  - `habit`, `habit-training`, `habit-changed`, `habit-nodata`: five weeks, the streak, the coming condition, and the sentence about unknown weeks.
  - `habit-hand`: a day of the last weeks is ticked and cleared; a day ahead is no button.
  - `habit-double`: both sessions show, and the one added by hand can be removed.
  - `loading`, `failed`, `offline`, `erased`: as drawn, with the undo day after an erase and the weight still there.
  - `unsent`, `refused`: waiting and refused entries with Resend and Discard.
  - `body`: the renamed tab; a stored link to the old name still opens it.
  - An answer that was asked before a tick does not take the tick back.
  - Sign-out, an erase and an undo leave no goal or habit in the page (KTD13).
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d1-goals.browser.mjs`, `node tests/d1-sleep.browser.mjs`, `node tests/d2-shell.browser.mjs` and `node tests/d1-laptop-layouts.browser.mjs` pass side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

### U7. Set up and change goals and habits

- **Goal:** The owner makes, changes, ends and removes a goal or a habit, and logs a number or a session.
- **Turns:** 60–80.
- **Requirements:** R41, R44, R131, R132, R135, R136, R137, R138, R141, R143, R150.
- **Dependencies:** U6
- **Design: D2**
- **Files:** `web/js/goal-forms.js`, `web/js/goals.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/goal-forms.spec.js`, `web/tests/shell.spec.js`, `tests/d2-goal-forms.browser.mjs`
- **Approach:** One module for both forms and the number, session, end and remove sheets. The live sentence and the start value come from the form's own fields and `GET /goals/now`; the service's codes are named at their fields.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** the plan form in `web/js/care.js` for fields, errors and a failed save.
- **Test scenarios:**
  - `goal-new`, `goal-new-keep`, `goal-new-own`, `goal-new-training`: the fields change with the measure and the type; the start is named from the last 14 days, or 4 weeks for training, or asked for where there is none.
  - `goal-errors`, `habit-errors`: each empty or impossible field is named, and the focus goes to the first.
  - `goal-change`: measure and type are text; saving says that a new line starts today.
  - `goal-end`, `goal-remove`: finished, stopped or keep going; removing says what stays saved.
  - `habit-new`, `habit-new-hand`, `habit-new-total`: a saved measure, a sentence ticked by hand, and a weekly total, each with its live sentence.
  - `habit-change`: one of the next four Mondays, the next one chosen at first.
  - `number`, `session`: an entry with its day, the list with Remove, and 1 to 600 minutes; without a connection both are kept from a screen that is open.
  - A sign-out or an answer 401 with a form open closes it and leaves nothing typed behind.
  - `saving`, `save-failed`: one press sends once; after a failure the fields keep what was typed.
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d2-goal-forms.browser.mjs` passes side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

### U8. Habits on Today, Settings and the privacy text

- **Goal:** Today shows and takes the day's habits, also without a connection, and Settings can erase and explain the new records.
- **Turns:** 55–80.
- **Requirements:** R80, R140, R150, R151, R152, R153, R156, R157, R159.
- **Dependencies:** U6
- **Design: D4**
- **Files:** `web/js/today.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/goals.js`, `web/js/shell.js`, `web/css/kit.css`, `web/privacy.html`, `web/tests/today.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/offline.spec.js`, `web/tests/onboarding.spec.js`, `web/tests/shell.spec.js`, `web/tests/fixtures/erases.json`, `tests/d1-today.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs`
- **Approach:**
  1. Today's habits with the second kept list of KTD11.
  2. Settings shows the weight and its date with Open Goals in place of the fields, and the erase words of the parts goals, targets and all.
  3. The texts of R153 in Settings and on the privacy page name weigh-ins, goals and habits.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `store` and `careLines` in `web/js/today.js`; the erase words in `web/js/settings.js`.
- **Test scenarios:**
  - `today`: a habit by hand is ticked and cleared, one that TopEnd checks says so with its count; no private entry is offered yet.
  - `today-bare`: without a habit the section is absent and the weight can be logged.
  - `today-offline`: hand habits come from the list kept today or yesterday, a tick and a weight are kept, the week's count follows the tick, and habits TopEnd checks are not shown; on the second day after, the list is gone.
  - `today-failed`: the habits' failure stands alone, and the plans still show.
  - Two ticks in a row on one day leave one line or none.
  - More stays as it is: four of seven steps are live until the second plan completes step 5.
  - `settings`: the weight has no field, and Open Goals leads to the tab.
  - `erase-goals`, `erase-targets`, `erase-all`: each says what goes and what stays, as drawn less the private entries; each drops only its part's waiting entries, and the kept habit list with goals or all.
  - `waiting`: an erase that can be undone names its part, and the question before the undo names goals and habits added since.
  - Sign-out ends the kept habit list as it ends the plans' list.
  - The privacy page and Settings name the same records as not sent.
- **Verification:** `(cd web && npx playwright test)` is green, and the six checks in Files pass side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: Chrome; the owner chooses the Google account.
3. After deploy (R80, R129): the session runs a script in the page that gives back only yes or no and counts: the weight typed earlier is listed as a weigh-in, and today's food target rests on it. It takes no picture and reads no value. Route: Chrome.
4. After step 3 (R41, R44, R136, R140, R157): the session asks the owner before any entry is made. After a yes it makes one invented goal on a typed number and one invented habit ticked by hand, checks them on Goals and Today with the same kind of script, and removes both. It enters no weight and starts no erase. Route: the session's question, then Chrome.
5. After step 4: the session sets this plan's row in the folder to shipped and adds `docs/dbml/goals.dbml` to the `domain_model` row of `CLOCKING.md`, through a documents-only pull request, and starts the second plan. Route: `gh` CLI.

## Risks

| Risk | Score | Answer |
|---|---|---|
| A past food target changes though no weight did | P2×I3 = 6 | U1 compares a year of targets before and after, with several weight versions. |
| A status or a week is wrong at a limit | P2×I2 = 4 | The rules are plain functions tested at each limit in U2 (KTD6), and the days counted are on screen. |
| Goals opens slowly over a long history | P2×I2 = 4 | One read per source (KTD8), with a counting test and three years of records in U4. |
| The change of `pending.js` loses an entry that waits on a device | P1×I3 = 3 | U5 sends lines that the version before kept. |
| An app shell from before the deploy still sends the weight with the profile | P2×I1 = 2 | The profile keeps taking it, and it counts for its date while no weigh-in does (KTD2). |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API | `(cd api && ./mvnw -B verify)` | U1, U2, U3, U4 |
| Web app | `(cd web && npx playwright test)` | U5, U6, U7, U8 |
| Design | `node tests/<name>.browser.mjs` for each check in a unit's Files, side by side with `docs/design/kit/step5/` | U5, U6, U7, U8 |
| Production | the steps under `## Operator steps` | the deploy, the earlier weight, one goal and one habit |

## Definition of Done

- Every unit's test scenarios pass, and each R-line is met by a unit that cites it, less the parts the scope boundaries give to the second plan.
- Every drawn state of D1 and D2, and those of D4 that U5, U6 and U8 name, exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- No real weight, goal or habit stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up is gone from the diff.

## Tail

One PR from `wave/first-release-step5-goals`.
