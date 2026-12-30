---
title: Dependency Tracking - Plan
type: feat
date: 2026-12-30
topic: dependency-tracking
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-30-first-release-step5-goals
execution: code
storm: docs/storms/2026-12-30-first-release-step5-goals
design_manifest: docs/design/2026-12-30-first-release-step5/README.md
---

# Dependency Tracking - Plan

## Goal Capsule

- **Objective:** The owner sees how long they have gone without something, or how much less of it they use, and nobody who glances at Today learns what it is.
- **Means:** A `dependency` module that no other feature reads, and a screen under More that alone gets the names (KTD1, KTD3).
- **Authority:** The approved folder `docs/storms/2026-12-30-first-release-step5-goals/`, then decisions 6, 14 and 39 of `docs/plans/2026-12-13-001-feat-first-release-plan.md`, then this plan.
- **Stop when:** something approved has to change (name the pillar: product, architecture or design), or a screen, message or log outside the dependency screen would need a track's name, unit or amount.
- **Execution profile:** Three units, one after another. It starts from `main` once `docs/plans/2026-12-30-001-feat-weigh-ins-goals-habits-plan.md` is on production.

## Product Contract

### Summary

The second of two plans for step 5. It ships tracks of abstinence and reduction, the private entry on Today, and the fifth live step under More. Weigh-ins, goals and habits come with the first plan.

### Key Decisions

- **A logged use starts a new run and the earlier runs stay visible** (session-settled: user-directed — chosen over a share of days alone and a plain reset: a hard reset can stop someone from logging). Governs R46, R145.
- **Urges and triggers are left out** (session-settled: user-directed — chosen over a one-tap strength and a full trigger record: less private text, and the journal is out of this release).
- **Goals and habits get a tab, dependency tracking sits under More** (session-settled: user-directed — chosen over everything under More and one tab for all three: the private part stays out of sight). Governs R149, R156, R157.
- **TopEnd measures and never advises.** It suggests no maximum, no target and no health effect. Governs R47, R146, R147, R148.

### Requirements

**Dependency tracking**

- R46. The owner shall be able to keep a dependency track as abstinence (time elapsed and milestones) or as reduction (a target per period and the trend against it).
- R47. The app shall present dependency tracking as measurement only and shall point to professional support, offering no treatment and no crisis help.
- R144. The owner shall be able to log a use with its day and time and, where the track has a unit, its amount, for now or an earlier moment, and to change or remove it.
- R145. Where a track is one of abstinence, each use shall end the running time and start a new one. The app shall show the time since the start or the last use, the earlier runs, the longest run and the share of days without a use in the last 90. A changed or removed use shall change them all.
- R146. Milestones shall be lengths of time only: 1 day, 1 week, 30, 90 and 365 days, and lengths the owner adds. The app shall name no effect on health.
- R147. Where a track is one of reduction, the owner shall type the maximum per day or per week. The app shall show the running period against it and the average of the last four full periods against the four before, or "not enough data yet" until the track has that many full periods, and shall never suggest a maximum.
- R148. The dependency screen shall always show this text: "TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous."
- R149. The name of a track, its unit and its uses shall appear on the dependency screen only. Today, the unsent entries and messages elsewhere shall call it a private entry.
- R158. The owner shall be able to end a track, which moves it under Ended on the dependency screen, to start it again with the entries it had, and to remove it, which takes it off every screen and keeps it saved until erased.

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

- Of R150 to R157 and R159, the parts about weigh-ins, goals and habits are built by the first plan and stay as they are.

**Deferred for later**

- Urges and triggers.
- Opening Dependency tracking without a connection.
- Reminders, the journal, medical records and any import (decisions 14 and 39).

**Outside this product's identity**

- Treatment, crisis help, a suggested maximum or a claim about health.

### Acceptance Examples

- AE17. **Covers R145.** Given 40 days without a use, one use and then 10 days without, when the owner opens the track, then it shows 10 days, an earlier run of 40 days and the longest run of 40 days.
- AE18. **Covers R149, R150.** Given no connection, when the owner logs a use, then Today lists one unsent private entry and names neither the track nor the amount.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). Two new modules, `goals` and `dependency`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). `goals` reads `nutrition`, `care` and `wearable`; `dependency` takes only the time zone from `nutrition`; nothing reads either but `data`.
- **Where** — `api/src/main/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/dependency/**` and their tests; `api/src/main/java/app/topend/api/nutrition/**` (weigh-ins); `api/src/main/java/app/topend/api/data/**` (two parts); `docs/dbml/**`; `web/js/**`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`, `web/tests/**`.
- **Reuse** — Body weight of a day (`BodyWeightPort.java:9`): keep the port, give it a new implementation. Every `Records` bean is exported and erased (`Records.java:13`): follow. Record made on a device (`DeviceRecord.java:29`, `DeviceIds.java:8`, `SavedTimes.java:7`): move to a shared package. Zone from the profile (`ProfileOwnerZone.java:13`): follow. Unsent entries (`web/js/pending.js:133`): extend.
- **Debt** — `web/js/shell.js:29`, `web/js/settings.js:35`, `web/js/onboarding.js:28` — own copies of the escape function that `web/js/log.js:28` exports — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD2. Goals read the other features, dependency tracking stands alone, and statuses and streaks are worked out when they are looked at, never saved (`docs/adr/0024-goals-read-the-other-features-dependency-tracking-stands-alone.md`)

### Key Technical Decisions

- KTD1. `dependency` takes the profile's time zone through one adapter towards `nutrition` and the entry helpers from `device`. No feature module depends on it; `data` reaches it only through its `Records` beans.
- KTD2. Tracks are versions (create, change, end, start again, remove) and uses are device records, as in the first plan's KTD5. A use's moment is saved as an instant, so a change of zone never changes the time elapsed.
- KTD3. Only `GET /dependency/tracks` answers names, units and amounts. Today reads `GET /dependency/places`, which answers each active track's `id`, `place` and `takesAmount` and nothing else. No log line and no error answer carries a name, a unit or an amount.
- KTD4. Runs, milestones, the share of clear days and the periods are pure functions in the module's domain. `runsOf` and `periodsOf` in `docs/design/kit/step5/data.js` are the reference; the R-lines win where the two differ.
- KTD5. The service answers the start of the running time as an instant, and the open screen counts on from it, so the figure is true without a new read.
- KTD6. A new maximum counts from the period it is made in; earlier periods keep theirs. When it changes between per day and per week, periods count from the change on, and the comparison says "not enough data yet" until there are enough of them.
- KTD7. The new kind `private` of `pending.js` belongs to the part `dependency`. Its line keeps the track's id, place, time and amount, and the name and unit only when it was made on the dependency screen. That screen adds name and unit by id from the tracks it has read, and says "Private entry" for a track that is not among them. Every other screen gets the line's words from one function that answers "Private entry" and the time. A message names the track only while the dependency screen is open; leaving it removes its messages and empties the live region.
- KTD8. The tracks' `id`, `place` and `takesAmount` are a third kept list with its own day, under the rules of R96. Only an erase of dependency tracking or of everything, and a sign-out, drop it.
- KTD9. `web/tests/fixtures/dependency.json` is the contract between service and app, checked by a service test. Every value is invented.
- KTD10. No markup carries a `style` attribute (`SecurityConfig.java:36`); values that vary go through `data-v` and `applyVars`.
- KTD11. `dependency.js` and `track-form.js` keep state in memory only and are named in the shell's `forget` and `dropAll`. There they close their sheets, and an answer asked before is ignored.

### Addresses

Under `/api`, for the signed-in owner only, with the CSRF header for every change. Without a profile they answer 409 `noZone`. A refused field answers 422 `{code}`, an entry for a removed or erased track 422 `gone`, a repeated entry 200.

| Address | Does |
|---|---|
| `GET /dependency/tracks` | every track with its results, the ended ones too |
| `GET /dependency/tracks/{id}/uses` | every counting use, newest first: `id`, `at`, `amount` |
| `GET /dependency/places` | `id`, `place`, `takesAmount` of the active tracks |
| `POST /dependency/tracks`, `POST /dependency/tracks/{id}/versions` | make, change; the kind cannot be changed |
| `POST /dependency/tracks/{id}/end`, `POST /dependency/tracks/{id}/resume`, `DELETE /dependency/tracks/{id}?versionId=` | end, start again, remove |
| `POST /dependency/tracks/{id}/uses` | a use, its change or its removal: `id`, `after`, `about`, `ageMs`, `at`, `amount`, or `removed` |

A track: `id`, `versionId`, `kind` (`stop`, `cut`), `name`, `unit`, `from`, `own`, `max`, `per`, `ended`. For abstinence: `since`, `first`, `earlier` (`from`, `to`, `days`), `longest`, `next`, `passed`, `span`, `clear`. For reduction: `now` (`from`, `to`, `sum`), `past` (at most eight, with `max`), `late`, `early`; the last two are null until there are enough full periods.

### High-Level Technical Design

```mermaid
flowchart LR
  N[nutrition] -->|time zone| D[dependency]
  D -->|names, units, amounts| S[Dependency screen]
  D -->|id, place, takes an amount| T[Today]
  S --> Q[unsent entries on the device]
  T --> Q
  Q -->|id, place, time, amount| S
  Q -->|Private entry| T
  D -->|its own part| X[export and erase]
```

### Assumptions

- A use without an amount counts as 1 in a reduction track.
- Several uses in one minute are several uses.
- The text of R148 has not been reviewed by a health professional.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | Tracks and uses in the service | `api/src/main/java/app/topend/api/dependency/**`, `api/src/test/java/app/topend/api/dependency/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `docs/dbml/dependency.dbml`, `web/tests/fixtures/dependency.json`, `web/tests/fixtures/erases.json` | none | 60–80 |
| U2 | The dependency screen | `web/js/dependency.js`, `web/js/pending.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/dependency.spec.js`, `web/tests/shell.spec.js`, `web/tests/device.spec.js`, `web/tests/layout.spec.js`, `tests/d3-dependency.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d2-shell.browser.mjs` | U1 | 65–80 |
| U3 | Set up a track, the private entry on Today, and erase | `web/js/track-form.js`, `web/js/dependency.js`, `web/js/today.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`, `web/tests/track-form.spec.js`, `web/tests/shell.spec.js`, `web/tests/today.spec.js`, `web/tests/offline.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/fixtures/erases.json`, `tests/d3-track-form.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs` | U2 | 60–80 |

### U1. Tracks and uses in the service

- **Goal:** The service keeps tracks and uses, works out runs and periods, and lets no other feature read them.
- **Turns:** 60–80.
- **Requirements:** R46, R144, R145, R146, R147, R149, R150, R151, R152, R153, R154, R155, R158.
- **Dependencies:** none
- **Files:** `api/src/main/java/app/topend/api/dependency/**`, `api/src/test/java/app/topend/api/dependency/**`, `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `docs/dbml/dependency.dbml`, `web/tests/fixtures/dependency.json`, `web/tests/fixtures/erases.json`
- **Approach:**
  1. The module of KTD1 to KTD6 with every address of the table.
  2. `DataUseCase.Part` gains `dependency`. `Records.Live` gains a count of private entries, never a name, for the question before an undo.
- **Patterns to follow:** the `goals` module of the first plan for versions, entries and stores; `ProfileOwnerZone` for the zone.
- **Test scenarios:**
  - Covers AE17.
  - A use logged now, one at an earlier moment, a changed one and a removed one each change the run, the earlier runs, the longest run and the share of clear days.
  - A use before the track's start, one ahead of now, and an amount of 0 or below is refused with its code.
  - 23 hours are 0 days and 24 hours are 1 day, also over the change of clocks; a change of the profile's zone leaves the time elapsed as it was.
  - Two uses on one day take one day from the share of clear days; a track 10 days old counts its share over its own days.
  - The milestones are 1, 7, 30, 90 and 365 days with the owner's own among them; one of 0 days, or one that exists, is refused.
  - A reduction per day and one per week: the running period, eight past ones and both averages; with seven full periods the comparison is null, with three both are.
  - A new maximum leaves earlier periods at theirs; a maximum of 0 is refused. A maximum changed from per day to per week starts new periods, and the comparison is null until there are enough.
  - End, start again with the entries it had, and remove; the time between end and start again stays in the run, because no use was logged.
  - `GET /dependency/places` answers exactly the three fields, and a captured log of every address holds no name, unit or amount.
  - An erase of `dependency` empties its collections alone, a later entry answers `gone`, and the undo brings them back.
  - `DependencyModuleTest` fails when a feature module knows `dependency`, when it knows a feature besides `nutrition`'s zone, or when it reaches an AI provider.
  - The fields of the real answers equal those of `dependency.json`.
- **Verification:** `(cd api && ./mvnw -B verify)` is green, and `EveryCollectionHasAKindTest` names each new collection.

### U2. The dependency screen

- **Goal:** The owner opens Dependency tracking under More, sees every track and its uses, and logs, changes and removes uses there.
- **Turns:** 65–80.
- **Requirements:** R46, R47, R144, R145, R146, R147, R148, R149, R150, R152, R155, R156, R158.
- **Dependencies:** U1
- **Design: D3, D4**
- **Files:** `web/js/dependency.js`, `web/js/pending.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/tests/dependency.spec.js`, `web/tests/shell.spec.js`, `web/tests/device.spec.js`, `web/tests/layout.spec.js`, `tests/d3-dependency.browser.mjs`, `tests/d5-more.browser.mjs`, `tests/d2-shell.browser.mjs`
- **Approach:** `dependency.js` words the service's results, with the use sheet and the list of uses; the text of R148 stands on top in every state of the screen. More leads to it and counts five live steps. The kind `private` comes with KTD7.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `goals.js` and `weigh.js` of the first plan for a screen and a sheet with unsent entries.
- **Test scenarios:**
  - `track`, `track-first`, `track-fresh`, `track-milestone`, `track-far`: the running time, the next milestone and the longest run, from the first hours to beyond a year.
  - `track-many`: five earlier runs and Show more.
  - `reduce`, `reduce-over`, `reduce-zero`, `reduce-new`: under, over and at none of the maximum, and "not enough data yet" with too few periods.
  - `two`, `track-empty`, `track-ended`: two tracks, none, and the ended ones with Start again and Remove.
  - `use`, `use-amount`, `use-errors`, `use-edit`: a use now or earlier, with an amount where the track has a unit; each wrong field is named.
  - `uses`, `uses-all`: twelve uses, then all of them.
  - `track-loading`, `track-failed`, `track-offline`, `track-refused`, `track-erased`: as drawn, each with the text of R148. A line made on Today whose track is gone reads "Private entry" with Discard.
  - `more`: the entry with its sentence that names show only there, and five of seven steps.
  - The text of R148 is on the screen word for word, and no text of the screen names an effect on health or suggests a maximum.
  - Leaving the screen leaves no name in the page, the title, the address, a message or the live region, also when it is left while a use is being sent.
  - A sign-out, an answer 401 with a sheet open, an erase and an undo each close the sheet and leave no name in the page.
  - The running time moves on while the screen stays open.
- **Verification:** `(cd web && npx playwright test)` is green, and `node tests/d3-dependency.browser.mjs`, `node tests/d5-more.browser.mjs` and `node tests/d2-shell.browser.mjs` pass side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

### U3. Set up a track, the private entry on Today, and erase

- **Goal:** The owner sets up, changes and ends a track, logs a private entry from Today, and can erase this part alone.
- **Turns:** 60–80.
- **Requirements:** R46, R144, R146, R147, R149, R150, R151, R152, R153, R157, R158, R159.
- **Dependencies:** U2
- **Design: D3, D4**
- **Files:** `web/js/track-form.js`, `web/js/dependency.js`, `web/js/today.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/shell.js`, `web/js/app.js`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`, `web/tests/track-form.spec.js`, `web/tests/shell.spec.js`, `web/tests/today.spec.js`, `web/tests/offline.spec.js`, `web/tests/settings.spec.js`, `web/tests/erase.spec.js`, `web/tests/privacy.spec.js`, `web/tests/fixtures/erases.json`, `tests/d3-track-form.browser.mjs`, `tests/d4-today-goals.browser.mjs`, `tests/d5-erase.browser.mjs`, `tests/d8-settings.browser.mjs`, `tests/d8-privacy.browser.mjs`
- **Approach:**
  1. The form for both kinds, and the sheets that end and remove.
  2. The private entry in Today's Log section, from the places of KTD3 or the kept list of KTD8, with the use sheet of U2 without name and unit.
  3. The erase words for dependency tracking and for all, and the texts of R153.
- **Files outside Placement:** `tests/*.browser.mjs` are the side-by-side checks with the kit.
- **Patterns to follow:** `goal-forms.js` of the first plan; the kept habit list on Today.
- **Test scenarios:**
  - `track-new`, `track-new-cut`: the fields change with the kind; the start is a day and a time.
  - `track-errors`: each wrong field is named; a maximum of 0 says "To count towards none, choose Stop it".
  - `track-change`: the kind is text; a new maximum says from when it counts.
  - `track-end`, `track-remove`: what stays and what goes, as drawn.
  - `today-private`: one track, one press to the sheet, titled "Private entry".
  - `today-two`: two tracks are named by their place; an amount is asked without its unit.
  - Covers AE18, in `today-offline`: the entry is kept and listed without name and amount, and the dependency screen, once its tracks are read, lists the same line with both. The line stored on the device holds neither name nor unit.
  - Without a track Today offers no private entry; with only ended ones neither.
  - `erase-track`, `erase-all`: what goes and what stays; the first drops only private entries that wait, and both drop the kept places; an erase of goals and habits or of medication and care leaves the places.
  - `settings`: the text names dependency tracking among the records not sent to an AI provider and says that the export shows it in readable form; the privacy page names the same records.
  - A sign-out or an answer 401 with the form open closes it and leaves nothing typed behind.
  - The question before an undo counts the private entries added since and names none.
  - A search of Today, More, Settings, every toast and the live region finds neither the name, the unit nor the amount of an invented track, in each state above.
- **Verification:** `(cd web && npx playwright test)` is green, and the five checks in Files pass side by side with `docs/design/kit/step5/` at 375, 1440 and 2550 px, dark and light.

## Operator steps

1. After deploy: the session reads the deploy run, whose "Health check" prints `/actuator/health reports UP`. Route: `gh` CLI.
2. After deploy: the owner signs in again on https://topend.app; the deploy ended the session. Route: Chrome; the owner chooses the Google account.
3. After step 2 (R46, R148, R149, R157, R158): the session asks the owner before any entry is made. After a yes every action runs in a script in the page that gives back only yes or no and counts. It counts the tracks, makes one invented track and keeps its id, logs one use for that id from Today, checks that Today never holds the name, removes the track by that id, and confirms that the first count is back. It takes no picture and starts no erase. Route: the session's question, then Chrome.
4. After step 3: the owner looks through Goals, Today and Dependency tracking, and accepts step 5 or names what is missing. Route: the session's question.
5. After the acceptance: the session sets S5 to Done in `docs/roadmap/first-release/ledger.md`, this plan's row in the folder to shipped, and adds `docs/dbml/dependency.dbml` to the `domain_model` row of `CLOCKING.md`, through a documents-only pull request. Route: `gh` CLI.

## Risks

| Risk | Score | Answer |
|---|---|---|
| A track's name shows outside its screen | P2×I3 = 6 | Only one address answers names (KTD3), one function words the line elsewhere (KTD7), leaving the screen clears it (KTD7, KTD11), and U3 searches every other screen for them. |
| A private entry lies readable on the device while it waits | P2×I2 = 4 | It is an approved warning; it goes when sent, discarded or erased. |
| A run is wrong after a change of clocks or zone | P1×I3 = 3 | Moments are instants (KTD2), tested over the change of clocks. |
| The owner reads a milestone as medical advice | P1×I3 = 3 | Milestones are lengths of time only, and the text of R148 is always on the screen. |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API | `(cd api && ./mvnw -B verify)` | U1 |
| Web app | `(cd web && npx playwright test)` | U2, U3 |
| Design | `node tests/<name>.browser.mjs` for each check in a unit's Files, side by side with `docs/design/kit/step5/` | U2, U3 |
| Production | the steps under `## Operator steps` | the deploy, one track, one use, and Today without its name |

## Definition of Done

- Every unit's test scenarios pass, and each R-line is met by a unit that cites it, together with the first plan's part of R150 to R157 and R159.
- Every drawn state of D3, and `today-private`, `today-two`, `today-offline`, `more`, `settings`, `erase-track` and `erase-all` of D4, exists in the app and passes the accessibility check in dark and light at 375 and 1440 px.
- No real name, use or amount stands in a test, a picture or a fixture.
- Functional spec updated for every behaviour this plan changes.
- Code of attempts that were given up is gone from the diff.

## Tail

One PR from `wave/first-release-step5-dependency`.
