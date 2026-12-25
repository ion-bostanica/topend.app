# TopEnd — functional spec by feature

One section per feature. SPEC-01, SPEC-02 and SPEC-17 to SPEC-23 are built, and of SPEC-24 the service's part for plans; in SPEC-03 the lines
marked "Built" are. SPEC-04 to SPEC-16 are the requirement areas of the product vision in
`docs/FUNCTIONAL_SPEC.md`, not built yet; each requirement keeps its id there, where the full text, rationale and non-functional requirements live.

## SPEC-01 Meal photo or words to nutrition proposal

An AI agent identifies the foods on a meal photo or in the owner's own words, resolves each against USDA FoodData Central through a tool it calls, and returns a structured nutrient proposal, stored as unconfirmed (SPEC-03).

- R1. `POST /nutrition/proposals` takes a multipart `photo` part (and an optional `takenAt` ISO instant) or JSON `{text}`, and answers 201 with the proposal: `id`, `source` (`photo` or `typed`), `provider`, `model`, `durationMs`, `tokens`, `items` (name, `fdcId`, quantity, unit g or ml, liquid flag, kcal, macros, micronutrients, 0..1 confidence), `totals` (kcal, protein, carbs, fat), overall `confidence`, `photo` (the URL of the reduced copy, or null), `text`, `status: unconfirmed`, `takenAt` and `createdAt` (plan R15, R17, R23, R24).
- R2. A multipart request without a `photo` part, or blank `text`, answers 400; a photo over 10 MB answers 413 (ADR 0013). No food found answers 201 with no items; an AI call past 60 seconds answers 504 and stores nothing (plan R70).
- R3. The agent calls `searchFoods` once with every food it sees and gets up to three candidates per food (fdcId, description, per-100 g/ml values of the nutrients the proposal uses); the searches of one call run at the same time, at most ten together, and a search that fails or takes over 3 seconds gives no candidates for that food only. The model returns only name, `fdcId`, quantity, unit and confidence; the service sets the liquid flag from the unit (ml is liquid). A food with no match, or an `fdcId` the tool did not return, keeps `fdcId` null and zero nutrients for the owner to fix (FR-NUT-2).
- R4. The service, not the model, computes the totals for the estimated quantity from the picked candidate: FDC value per 100 g or ml × quantity / 100, rounded to 0.01. Micronutrients are iron, calcium, potassium, sodium and vitamin C (MG), where FDC has them.
- R5. The provider is `spring.ai.default` (`anthropic` or `openai`); both run the same tool, the same instructions and the same output schema for a photo and for typed words (ADR 0001, ADR 0012). The instructions are the system message; on Anthropic the system message and tool definitions are prompt-cached. The Anthropic model is `claude-sonnet-5-6` (`spring.ai.anthropic.chat.model`): a smaller one took chocolate-covered peanuts for beans (owner, 2026-12-23). A thinking block the model puts before its answer is dropped from each round; its tokens still count.
- R6. Tokens per model call are counted in the `gen_ai.client.token.usage` metric (tagged by provider, model and token type), read at `/actuator/metrics`, which needs the owner's sign-in. Each extraction logs one line of numbers only: milliseconds and tokens of each model round, count and milliseconds of the USDA searches, and the total; never the words, the foods, the photo or a key. Each proposal also stores the model that answered, the tokens summed over every round of the tool loop, and the time the service measured around the call (plan R17).
- R7. After each start in production the service warms up once in the background: one extraction of the fixed words "one apple" by the provider in use, about 3,000 tokens, and one reduction of a generated image, so the first meal after a restart does not wait for a cold service. It starts once the service is ready, delays neither the start nor the health check, stores nothing and uses no owner data; a failure is logged by its type and changes nothing else. It is skipped without the provider's key, and is off unless `TOPEND_WARM_UP` is `true` (`topend.warm-up`), which only `docker-compose.prod.yml` sets.

### Workflow

```mermaid
flowchart TD
  subgraph Owner
    s([Takes a meal photo]) --> up[Uploads the photo]
    rv([Reviews the proposal])
  end
  subgraph API
    sz{Photo at most 10 MB?}
    rj([413 Content Too Large])
    ex[Sends photo, prompt, tool and schema to the model]
    tot[Computes totals from per-100 g values × quantity]
    pr[Returns the proposal]
  end
  subgraph Model
    id[Identifies foods and quantities]
    more{Food left to resolve?}
    pick[Picks an fdcId per food and sets confidence]
  end
  subgraph FoodData Central
    fs[Searches all foods in one call, three candidates each]
  end
  up --> sz
  sz -- no --> rj
  sz -- yes --> ex
  ex --> id
  id --> more
  more -- yes --> fs
  fs --> more
  more -- no --> pick
  pick --> tot
  tot --> pr
  pr --> rv
```

## SPEC-02 Confirm, correct and delete a meal

The owner confirms a stored proposal into a meal, linked to it; corrections and deletes add versions. Everything is kept in MongoDB across restarts and deploys (plan R6, R13, R14).

- R1. `POST /nutrition/meals` takes JSON `{proposalId, eatenAt, items}` (the proposal's item shape, as confirmed or edited) and answers 201 with the meal: `id`, `proposalId`, `source` (the proposal's), `author`, `eatenAt`, `version` 1, `items`, `totals`, `aiError`, `createdAt`, `changedAt` null, `deleted` false. The meal takes its proposal's id, so one proposal gives one meal, also when two confirms arrive at the same moment; the proposal becomes `confirmed` once its meal is stored (plan R13, R14).
- R2. An empty or missing item list, or a missing `proposalId`, answers 400; an unknown proposal 404; a proposal already confirmed or rejected 409. A missing `eatenAt` is the time of the call.
- R3. `POST /nutrition/proposals/{id}/reject` answers 204 and keeps the proposal as `rejected`.
- R4. `PUT /nutrition/meals/{id}` with `{eatenAt, items}` saves the next version and answers it with `changedAt`; `DELETE /nutrition/meals/{id}` saves a deleted version and answers 204. Earlier versions are kept; a deleted meal leaves day totals and AI-error averages but stays stored; changing a deleted meal, or changing or deleting one another call changed at the same moment, answers 409. Deleting a deleted meal again answers 204, adds no version and puts the deleted version into the history if a failed write left it out. A write that fails half-way can be sent again and the history holds only versions that were stored (plan R85, AE14).
- R5. The author of every proposal, meal and version is the signed-in owner's Google `sub`, never a field of the body; the source is `photo` or `typed` (plan R7, R68).
- R6. `GET /nutrition/photos/{id}` answers the reduced copy as `image/jpeg`: long edge at most 1,280 px, re-encoded as JPEG; the original upload is never stored. A format the service cannot read is kept as sent, which the app already reduces to such a JPEG (plan R86).
- R7. The stored shape is `docs/dbml/nutrition.dbml`: collections `proposals`, `photos`, `meals` (latest version) and `meal_versions` (append-only).
- R8. `GET /nutrition/export` answers one zip (`application/zip`) of every meal, target and care record: `proposals.json`, `meals.json` (latest versions), `mealVersions.json` (every version), `profile.json` (every version), `settings.json` (the whole settings history), `planVersions.json` (SPEC-24) and `photos/<id>.jpg`, with `careMarks.json` and `careUses.json` (every mark and logged use, SPEC-24). Each JSON record carries its source, time and author; profile and settings versions, which the owner always types, are marked `typed` (plan R8, R68, AE14).
- R9, R105. `DELETE /nutrition/data/{part}?confirm=<part>`, with `part` `meals` (meals, versions, proposals, photos), `targets` (profile and settings versions), `care` (medication and care) or `all`, takes the part's records off every list, total and export at once and sets them aside for seven days (ADR 0020). It answers 200 with `id`, `part`, `erasedAt`, `deleteAt` and `erased` (`{<kind>: <count>}`) when every record is moved, or 202 with the same when the move takes longer than 20 seconds or was stopped and goes on by itself. A missing or different `confirm`, or an unknown part, answers 400 and erases nothing. Only records saved up to the erase's instant move; a meal changed after it stays, and a confirmation in flight does not bring its proposal back. The backups are not touched until the records are deleted for good. The logs hold the part and the count, never record content (plan R9, R68).
- R106. `GET /data/erases` lists the erases that are neither undone nor deleted, oldest first: `id`, `part`, `erasedAt`, `deleteAt`, `state` (`erasing`, `waiting`, `undoing`, `deleting`) and `added`, what is live now in that part: `plans` by name, `bodyData` true or false, `meals` as a count (AE6). `POST /data/erases/{id}/undo` brings back every record of that erase as it was and leaves every other erase alone; what was added since stays, and where the same record is live again the one saved later counts. It answers 200, also when repeated; 202 when it goes on by itself; 409 while the erase is being deleted; 410 when it was deleted; 404 for an unknown id.
- R105, R106. `DELETE /data/erases/{id}?confirm=<id>` deletes the erase's records for good without waiting: 200, also when repeated; 202 when it goes on by itself; 409 while it is being undone or when it was; 404 for an unknown id; 400 without the same id in `confirm`; 503, with nothing deleted, when the backups cannot be asked for or not every record is set aside yet. At the start of the service and every minute an erase whose seven days are over is deleted the same way. The backups are then replaced: a fresh dump is taken and every older archive deleted, usually within minutes, retried a minute after each failure until it succeeds (`deployment/README.md`).
- R105. Erases, undos and deletions run one at a time in the order asked for. One that is stopped, also by a restart, goes on within a minute with no record lost or doubled. Erases are kept in the collection `erases`, their records in `erased_<collection>`; a finished erase keeps only its id, part, state and times.
- R68. The service delivers saving, source marking, export and erasure for every record kind it keeps: proposals, photos, meals, meal versions, profile versions, target settings and plan versions. A new record kind joins the export and the erase when it is added; a test fails, and names the collection, when one belongs to no kind.
- R95, R105. Export and erase stand in a `data` module of their own, to which every feature hands its records, their part, their collections and what is live now (ADR 0018). `DELETE /nutrition/data/care?confirm=care` answers 200 with `erased.planVersions`, `erased.careMarks` and `erased.careUses`, the numbers of records erased. The app offers every part, the seven days, **Undo** and **Delete now** in **Settings** (SPEC-21).

### States

```mermaid
stateDiagram-v2
  [*] --> Unconfirmed: photo or words proposed
  Unconfirmed --> Rejected: owner rejects
  Unconfirmed --> Confirmed: owner posts the items, meal version 1
  Confirmed --> Confirmed: owner corrects, version n+1
  Confirmed --> Deleted: owner deletes, version n+1
```

## SPEC-03 Nutrition tracking

Nutrition beyond the photo: text and voice logging, micronutrients, daily targets, supplements and medications.

- FR-NUT-2. Keep the AI proposal and the confirmed value side by side, so estimator drift is measurable.
  - Built: every meal carries `aiError` {kcal, proteinG, carbsG, fatG} = its proposal's totals minus its latest version's totals, so a negative value means the AI was under (a 620 kcal proposal confirmed at 800 kcal is −180 kcal, plan AE2). `GET /nutrition/ai-error` answers `{photo: {count, meanKcal, meanAbsKcal}, typed: {…}}` over meals not deleted, each with the number of meals behind it (plan R81).
  - Built: `GET /nutrition/days?from&to&zone` answers one entry per local date in the owner's zone (default UTC, at most 366 days), `{date, totals, meals[]}`, from the latest version of meals not deleted; proposals never count (plan R14, R85).
- FR-NUT-3. Track micronutrients from USDA FoodData Central, Open Food Facts and a local custom-food table.
- FR-NUT-4. Log meals by text and voice; recurring meals repeat in one tap.
- FR-NUT-5. Derive each day's calorie and macro targets: resting energy by Mifflin-St Jeor from weight, height, age and sex (asked at first sign-in) × a daily-living factor + the day's activity energy; protein and fat in g/kg per day type (Hard, Easy, Rest); carbs fill the rest; the goal phase (Lose fat, Get stronger, Stay steady) adds or takes a share of energy. Every factor has an editable default and keeps its history; each target shows the weight it used and that weight's date; fasting windows mark whole days as fasts (plan decisions 25 and 36).
  - Built, profile: `GET /nutrition/profile` answers 404 until the owner has one (the app asks for it before showing targets) and then `{id, heightCm, birthDate, sex, weightKg, weightDate, zone, author, savedAt}`. `PUT /nutrition/profile` with `{heightCm, birthDate, sex (male|female), weightKg, weightDate?, zone}` saves a new version and answers it; a missing `weightDate` is today in `zone`. Height outside 100–250 cm, weight outside 30–300 kg, a birth date less than 10 years ago, a future weight date or an unknown zone answers 400. Every version is kept in `profile_versions` (plan R6, R7, R10, R80, R84).
  - Built, settings: `GET /nutrition/settings` answers `{current, defaults[]}`: `current` is `{dailyLivingFactor, hard, easy, rest, week, goalPhase, phaseShares, fastingWindows, effectiveFrom, edited, author, savedAt}` (each day type `{plannedActivityKcal, proteinGPerKg, fatGPerKg}`, `week` seven day types Monday first, a fasting window `{startDay, startTime, hours}`), and `defaults[]` names every factor the owner has never set. Defaults: daily-living factor 1.2; Hard 600 kcal, 2.0 g/kg protein, 1.0 g/kg fat; Easy 300 kcal, 1.8, 0.9; Rest 0 kcal, 1.6, 0.8; week Hard, Easy, Hard, Easy, Rest, Hard, Rest; goal phase Stay steady; phase shares Lose fat −15 %, Get stronger +10 %, Stay steady 0; no fasting windows. `PUT /nutrition/settings` takes any of those factors (absent ones stay as they are), saves a new version in effect from today's local date in the profile zone, and answers like the GET; a factor out of range (daily-living factor 1.0–2.5, negative day factors, shares beyond ±50 %, a fasting window under 1 or over 168 hours) answers 400 (plan R26, R80).
  - Built, settings history: `GET /nutrition/settings/history` answers every saved version, oldest first, each with its `savedAt`, `author` and `effectiveFrom`; versions are never changed (`target_settings`, plan R6, R80).
  - Built, targets: `GET /nutrition/targets?from&to` (at most 366 days) answers one entry per local date, computed on read from the settings version in effect on that date (before the first save, the defaults): `{date, dayType, goalPhase, fast, kcal, proteinG, fatG, carbsG, restingKcal, activityKcal, activitySource, weightKg, weightDate, settingsId}`. Age is taken on the date; resting energy is 10 × kg + 6.25 × cm − 5 × age, +5 for a man and −161 for a woman; kcal = (resting × daily-living factor + activity) × (1 + phase share); carbs = (kcal − 4 × protein − 9 × fat) / 4, never below 0. A 30-year-old man, 180 cm, 80 kg on a Hard Stay-steady day with defaults gets 2,736 kcal, 160 g protein, 80 g fat, 344 g carbs (plan AE13). The weight is the latest typed on or before the date, else the earliest. Without a profile it answers 404 (plan R26, R80, R84).
  - Built, activity: `activitySource` is `planned` (the day type's planned activity energy) while no activity is recorded for the day; an activity recorded through the activity port replaces it as `recorded`. Only the planned source exists until Garmin joins (plan R87, decision 26).
  - Built, fast days: `fast` is true when a fasting window, counted in elapsed hours from its weekly start in the profile zone (so a clock change moves its local end), covers the whole local day; the app shows such a day as a fast, not a shortfall. Sunday 20:00 for 36 hours makes Monday a fast; for 24 hours, no day (plan R28, AE4).
  - Built: the stored shape is `docs/dbml/targets.dbml` (`profile_versions`, `target_settings`); targets are never stored. Profile and settings versions carry the owner's Google `sub` as author, never a field of the body (plan R7, R68).
- FR-NUT-6. Keep a supplement and medication register with schedules, tapering and adherence: SPEC-24.
- FR-NUT-7. Share today's fuelling state with training, and back.

## SPEC-04 Sleep

Sleep from Garmin first, stored device-agnostic, with a nightly self-report beside it.

- FR-SLP-1. Ingest sleep sessions, stages, HRV, SpO2, respiration, body battery and sleep score from Garmin.
- FR-SLP-2. Store sleep in a device-agnostic schema so other devices need no migration.
- FR-SLP-3. Store a nightly self-report next to device data and track their divergence.
- FR-SLP-4. Feed sleep debt, HRV trend and consistency into training and pattern detection.

## SPEC-05 Training metrics and performance

Training from Garmin, idempotent ingestion, non-device sports and performance modelling.

- FR-TRN-1. Ingest activities, splits, sets, zones, readiness, training status, VO2 max and records from Garmin.
- FR-TRN-2. Never re-fetch archived dates; ingestion is idempotent and incremental.
- FR-TRN-3. Log non-device sports with sport-specific metrics.
- FR-TRN-4. Model load, fitness, fatigue and form, and per-goal progression.
- FR-TRN-5. Push planned structured workouts to the watch.

## SPEC-06 Goal progress tracking

Goals bound to a measurable metric, ranked, broken into milestones, with an on-track status.

- FR-GOL-1. Every goal binds to a metric with a target and deadline.
- FR-GOL-2. Goals carry a priority rank that resolves conflicts.
- FR-GOL-3. A goal decomposes into dated milestones with required against actual rate and a projected landing date.
- FR-GOL-4. Each goal shows ahead, on track, at risk, off track or stalled, with evidence.
- FR-GOL-5. One main dashboard and one per life area.

## SPEC-07 Health records

Clinical records as FHIR resources in an encrypted local store, imported from compatible sources and exportable.

- FR-EHR-1. Store FHIR R4 resources in an encrypted on-device database.
- FR-EHR-2. Import manual bundles and lab PDFs first, then Apple Health Records, Health Connect, SMART-on-FHIR and national portals.
- FR-EHR-3. Lab values join the same timeline as wearable data.
- FR-EHR-4. Export the complete record as a FHIR bundle in one click.
- FR-EHR-5. Clinical data reaches a third-party model only with explicit per-session, per-scope consent.

## SPEC-08 Habits

Habits defined by a measurable condition, verified from data where possible, with a streak policy per habit.

- FR-HAB-1. A habit is a measurable condition, not a checkbox.
- FR-HAB-2. Verify habits automatically from ingested data; manual confirmation is the fallback.
- FR-HAB-3. Strict streak, rolling N-of-M window or trailing average per habit.
- FR-HAB-4. A habit may name the goal it serves.

## SPEC-09 Dependency tracking

Abstinence and reduction tracks as ordinary metrics on the timeline, at the highest sensitivity.

- FR-ADD-1. Support full abstinence and managed reduction tracks.
- FR-ADD-2. Treat this data as highest sensitivity in sync, model calls and exports.
- FR-ADD-3. Log triggers and urges with their context.
- FR-ADD-4. Correlate urges with sleep, training and nutrition on the same timeline.
- FR-ADD-5. A measurement tool, not a therapy: signpost professional support.

## SPEC-10 Long-term goals and blocks

Multi-year goals, periodised blocks rolling up to them, and an automatic retrospective at each block end.

- FR-LTG-1. Goals may span years with no annual reset.
- FR-LTG-2. Periodised blocks with per-block targets.
- FR-LTG-3. An automatic retrospective at block end.
- FR-LTG-4. Visual on-track dashboards.

## SPEC-11 Retrieval and knowledge graph

One time-aware retrieval layer and knowledge graph over every record, with citations on every answer.

- FR-AI-1. Answer natural-language questions across every domain.
- FR-AI-2. Keep a knowledge graph of entities and typed relations.
- FR-AI-3. Resolve relative time ("since the block started") correctly.
- FR-AI-4. Every answer cites the records behind it.

## SPEC-12 Specialised coaches

Fitness, nutrition, recovery, health, discipline and time coaches sharing one memory, arbitrated by the constitution.

- FR-AI-5. Six coaches share one memory and one data layer.
- FR-AI-6. Conflicts resolve by the constitution's priority order, with both positions shown.
- FR-AI-7. Coaches share long-term memory.
- FR-AI-8. Coaches differ in competence, not personality; no sycophancy.

## SPEC-13 Planning on request

Dated, executable plans on request, checked against the constitution and replanned when sessions are missed.

- FR-AI-9. Produce week, day, meal and block plans on request.
- FR-AI-10. Reject and regenerate a plan that breaks a constitution rule.
- FR-AI-11. Each planned session names the goal it serves and why.
- FR-AI-12. A missed session proposes an adjustment to the rest of the week.

## SPEC-14 Supplement suggestions

Context-aware, evidence-graded supplement suggestions behind a hard safety rail.

- FR-AI-13. Suggest from load, sweat loss, weather, nutrient gaps, labs, sleep and the intake register.
- FR-AI-14. Each suggestion carries an evidence grade, the gap, the expected effect and interactions.
- FR-AI-15. Informational only, with sources; never dosing for a medical condition.

## SPEC-15 Long-term pattern recognition

Background scans across the whole timeline that surface cross-domain hypotheses with honest statistics.

- FR-AI-16. Periodic scans for regressions, injury antecedents, sleep decline, deficits, habit decay and seasonal effects.
- FR-AI-17. Cross-domain correlations presented as hypotheses with strength and evidence.
- FR-AI-18. Each confirmed pattern proposes a testable intervention with a review date.
- FR-AI-19. Multiple-comparison correction, minimum evidence, and a "not enough data yet" state.

## SPEC-16 Dashboards

A main on-track view, per-area drill-downs, a goal roadmap view and a correlation timeline, honest about estimates.

- FR-DSH-1. Main dashboard: on track overall, one tile per area and today's most important action.
- FR-DSH-2. Per-area dashboards.
- FR-DSH-3. Goal roadmap view with required against actual rate.
- FR-DSH-4. Overlay any metrics on one time axis with event annotations.
- FR-DSH-5. Show confidence bands and tell measured, confirmed and estimated data apart.

## SPEC-17 Privacy page

A static page at `/privacy`, open without sign-in, that Google's consent screen links to (#18).

- Says TopEnd is a single-owner service; Google sign-in (openid, email, profile) is used only to check the owner's account id.
- R101. Says no data is sold or shared with third parties, that the records are on the owner's server in an encrypted database with daily backups, and that encrypted copies of the backups lie in the owner's own Oracle storage.
- Points to the support email on the consent screen for contact.

## SPEC-18 Log a meal in the app

The owner logs a meal from a photo or in plain words, waits on screen, checks the AI's proposal and adds it to today; a capture made without a connection is kept on the device. Built to D6 (Log) with two recorded deviations: the owner waits on screen (decision 29) and types the meal in free words (decision 35). Its layout follows `docs/design/2026-12-23-laptop-layouts/`: from an app width of 1,200 px **Log a meal**, **Check the proposal** and **Added to today** stand in two columns that fill the window, below it they stack.

- R23, R24. The **+** (in the tab bar at the bottom of the screen on a phone, in the side rail on a laptop) opens **Log a meal**. **Take or choose a photo** picks or takes a photo; the device reduces it to a JPEG with a long edge of at most 1,280 px and sends it with its capture time to `POST /api/nutrition/proposals`. **Or type the meal** sends the words (for example "two eggs and toast") to the same call; the proposal has the same shape. Words typed and not sent stay in the field when the screen is redrawn (the connection drops or returns, the browser offers the install) and when another capture is kept under **Not sent yet**. **Today so far** shows today's energy and protein against their top ends once they are read; without a target or a connection it is left out.
- R71. The capture time is the photo's EXIF time (its offset when the camera wrote one, else the owner's time zone), else the file's time; a typed meal's time is when it was typed. **Check the proposal** shows it as **Meal time**, which the owner can change; the meal is stored with the time shown when it is added. The energy level, the button and **Added to …** follow the day of that time: "today", or the day by name ("Add to Mon 21 Dec", "Added to Mon 21 Dec").
- R70, R17. While the AI reads, the screen shows the elapsed seconds against the 60-second limit. The proposal call waits up to 60 seconds. A 504 or no answer within 60 seconds shows "The AI took too long", any other failure "The AI could not read it", a proposal with no items "No food found"; each keeps the photo or words, also under **Not sent yet** (R78), and offers **Try again** and **Type it instead**. A proposal over 5,000 ms or 15,000 tokens is not a failure: **Working and cost: over its top end** opens the time and tokens as two bands against their top ends with what went over ("Time is over its top end by 3.0 s."); otherwise it reads "Inside both top ends." The time over or left is worked out from the total as it shows (5,150 ms reads 5.2 s and 0.2 s over, R89); a time over its top end by less than 0.1 s reads as 0.1 s over. It also names the provider ("Anthropic" or "OpenAI", as **Check the proposal** does), the model and the tokens, and shows **How far the AI was off** (SPEC-19 R81). On a laptop it is a panel of 460 px in the place of the energy column, narrower where that column is (below about 1,440 px), so the food names stay in view; the column hides and the buttons beside the panel dim. Without a target for the day there is no energy column: the panel then stands to the right of the proposal, and where the window is too narrow for both it covers the proposal from the right as little as it can; on a phone it is a sheet at the bottom. The page behind takes no focus; **Close**, Escape or a click beside it closes it and focus returns to the link.
- R25. **Check the proposal** lists each item with its USDA FoodData Central id, its portion in g or ml (an AI guess until changed: "AI guess. Sure of this", "Changed by you. The AI guessed 100 g") and **Remove**. **Add a food the AI missed** takes plain words, reads them through the same proposal call and adds the foods it finds as "Added by you". The totals (energy, protein, carbohydrate, fat) are summed by the app from the AI's values scaled to each portion. A portion that is empty or 0 is not saved: the food says "Enter a portion above 0, or remove it."; a food stored at 0 has no values to scale and says to remove it and add it again. When the target of the meal's day is known, that day's energy level stands above the proposal with the meal shown as proposed, not counted (beside it on a laptop). The meals already counted are one layer there, "3 meals today, already counted"; on a phone they are a line under the figure, "1,343 kcal already counted today". Here and on **Added to today** the level is only as tall as its content, at most 480 and 420 px, with a fixed small gap above the figure; nearly full and over the top end it keeps the full height. **Add to today** sends `POST /api/nutrition/meals` with the proposal id, the meal time and the checked items, then shows **Added to today** with the meal, its macros, its time and **Working and cost**; **Done** opens **Nutrition** (SPEC-19), where the meal now stands, **Log another** starts again, and so does the **+** after leaving a finished or failed meal by the menu. Each stage starts at the top of the screen; a change within a stage keeps the scroll position. **Discard** sends `POST /api/nutrition/proposals/{id}/reject` and returns to **Log a meal**; nothing is counted. When the service answers that the proposal is already settled (409), the app reads the day again and shows the meal as added, or returns to **Log a meal** with "Already settled."; when the proposal is no longer stored (404) it returns there with "This proposal is gone."; that note is gone on the next visit. Erasing meals (SPEC-02) also drops an open proposal. A reconnect keeps an open proposal with its changes, the control in focus and the scroll position.
- R78. With no connection, or when the service cannot be reached (no answer, 502 or 503), the app says "No connection. Your meal is kept on this device until you send or discard it.", keeps the photo or words with their time in the device's IndexedDB, and lists them under **Not sent yet** on **Log a meal** and on **Nutrition** (SPEC-19), after a reload too, with **Send** and **Discard** for each. A capture the AI could not read is listed there too. A sent capture leaves the list once its proposal arrives; typed words leave it when **Type it instead** puts them back in the field. With the device's storage off the capture is listed all the same, until the app closes, and the list says "This device does not store it: send it before you close TopEnd."
- R10. Times show in the owner's time zone from `GET /api/nutrition/profile`, else the device's; amounts are metric (kcal, g, ml).
- R63. The screens use the kit's classes and both palettes and pass axe at WCAG 2.2 AA in dark and light, at 375 and 1440 px; each new screen moves focus to its heading and announces its state.

## SPEC-19 Nutrition in the app

**Nutrition** shows each day's meals and totals against that day's targets, the week, the AI's error per meal, and lets the owner change or delete a meal. Built to D5 (Nutrition: week bars, the day level against the top end, macros) and D2 (menu) with the deviations recorded for decision 31: the per-meal AI error line, the fast-day state, change and delete with versions, and the unsent captures list. Its layout follows `docs/design/2026-12-23-laptop-layouts/`: from an app width of 1,200 px the week, the day's level with its macros, and the meals stand side by side and fill the window; below it they stack as week, level, meals, macros.

- R77. **Nutrition** is the second part of the menu (SPEC-23); **Done** after adding a meal lands on it with focus on its heading. **Change the meal** starts at the top.
- R27. **Nutrition** reads `GET /api/nutrition/days` and `GET /api/nutrition/targets` for the last seven local days, today last. The week is seven bars under one top-end line, each a level of that day's confirmed energy against its target (named, for example, "Tue 22 Dec: 1,800 of 2,400 kcal"); tapping a bar shows that day. On a laptop the bars lie down as rows, each with its kcal. The day's type ("Easy day") stands beside its date. The day shows its energy as a level with each meal as a layer and the headroom as the figure ("600 kcal of headroom"), or how far it went past ("+300 kcal over the top end"). The level is only as tall as its content, at most 380 px (360 px when stacked), with a fixed small gap above the figure; nearly full and over the top end it keeps the full height. The day also shows protein, carbohydrate and fat as bands against their targets. Switching the day, or a change or delete, keeps the control in focus at its place on the screen; after a delete that is **Delete** of the next meal. A day without a target shows its totals and "No target for this day yet."; today without meals shows "No meals yet. Tap + to log one." with **Log a meal**.
- R28, AE4. A day a fasting window covers wholly (`fast` on its target) with no meals shows **Fast** ("An empty log is not a shortfall.") with no level and no headroom; its bar reads "Fast", and **Meals** says "No meals on this fast day." with **Log a meal**. A fast day with meals is tagged "Fast day, meals logged" and shows its level as usual.
- R81, AE2. The app shows for each confirmed meal the difference between its AI proposal and its latest version, and running averages for photo and for typed meals, counting only meals captured in the app. Each meal shows its time, whether it came from a photo or was typed, and the AI's error against its latest version ("AI guessed 180 kcal too low", "… too high", "AI guess was right"). The averages show only in **Working and cost** (SPEC-18), read from `GET /api/nutrition/ai-error` each time it opens: **How far the AI was off** shows photo and typed meals apart, each with the mean size of the error in kcal, its count and its direction ("4 meals, mostly too low"); under three meals it shows "Too few meals for an average" and no figure, and when they cannot be read "The averages could not load."
- R85, AE14. **Change** opens **Change the meal** with the same check as a proposal (SPEC-18): each food's portion, **Remove**, **Add a food the AI missed**, the meal time and the totals summed by the app; **Save the change** sends `PUT /api/nutrition/meals/{id}` and the day's totals use the new version, the meal then reading "Changed on 22 Dec 2026"; **Cancel** leaves it as it was, and so does going to another screen; a reconnect keeps the open change. A week read before a change, a delete or a new meal is never drawn after it. **Delete** asks "Delete this meal?" (it leaves the totals and averages and stays saved, with its versions, until erased) with **Delete** and **Keep**; **Delete** sends `DELETE /api/nutrition/meals/{id}` and the meal leaves the day. When a change or a delete answers 409 or 404, the app reads the week again, shows the day and says "This meal was changed or deleted meanwhile." or "This meal is no longer stored."; only no answer or another failure reads as "TopEnd can’t reach its server".
- R78. Captures kept on the device are listed under **Not sent yet** with their time; **Send** opens **Log a meal** and sends the capture there, **Discard** asks "Discard this capture? It can't be recovered." with **Discard** and **Keep**.
- R10. Dates and times are in the owner's time zone from `GET /api/nutrition/profile`, else the device's; amounts are metric (kcal, g).
- R63. A lost connection and a reconnect keep the control in focus and the scroll position on every screen; until the service answers, the screen stays as it was. Offline or with the service out of reach the screen still opens, showing the last loaded week and the unsent captures, and nothing loads. It uses the kit's classes and both palettes and passes axe at WCAG 2.2 AA in dark and light at 375 and 1440 px.

## SPEC-20 First-login onboarding and the Targets section of Settings

The owner gives their body data once at first login, and sets day types, goal phase, fasting windows and factors in **Settings**, seeing the targets that follow. Built to D8 (onboarding and Settings) and D2 (menu) with the deviations recorded for decisions 25 and 31: the onboarding asks body data instead of units, consents and provider, and Settings sets the targets, built from kit parts. The layout of Settings follows `docs/design/2026-12-23-laptop-layouts/`: from an app width of 1,200 px body weight, goal phase and the folds stand left, the next 7 days and **Your data** right, and the columns fill the window; below it they stack as weight, goal, next 7 days, folds, data.

- R84. After sign-in the app reads `GET /api/nutrition/profile`. A 404 opens the onboarding before any other screen, with no menu: **Set up**, then "Step 1 of 3" **What are you working toward?** (**Main goal**: Lose fat, Get stronger, Stay steady), "Step 2 of 3" **Your body** (height in cm, body weight in kg, **Weighed on**, today by default, birth date, sex) and "Step 3 of 3" **Your time zone** (the device's zone, changeable). **Next** stays on a step until each field is given and names the missing one; **Back** keeps what was typed. **Open TopEnd** sends `PUT /api/nutrition/profile` and `PUT /api/nutrition/settings` with the goal phase, then lands on **Today** (SPEC-23); a failed save stays on the step and says "Not saved." The next login, with a profile, skips it. A profile read that fails for any other reason leaves the app as it was. Each step starts at the top. A lost connection and a reconnect keep what was typed, the field or button in focus and the scroll position (R89).
- R80. **More** → **Settings** shows **Body weight** (the weight and **Weighed on**, saved together by **Save the weight** with one `PUT /api/nutrition/profile`, so the earlier weigh-in stays unless the date is the same; height, birth date, sex and the time zone are shown), **Goal phase**, **Your next 7 days**, where the day type (Hard, Easy or Rest) is chosen in each day's row and applies to that weekday every week, and three folds, each with its present value in one line ("Sunday 20:00 for 36 h, covers Monday"): **Fasting windows** (each "Sunday 20:00 for 36 h" with the weekdays it covers from start to end, "Covers Monday", and **Remove**; a new one is set by **Starts on**, **At** and **Lasts** in hours, its covered days shown before **Add the window**), **Factors** (daily-living factor; planned activity kcal, protein and fat g/kg for hard, easy and rest days; the energy share per goal phase in %) and **History**. A fold stays open across a redraw and a save. Each factor never set is tagged "default"; once changed the tag goes. A factor put back to the value it had is not saved: the tag stays and **History** gets no version. Every change to the targets is saved at once with `PUT /api/nutrition/settings`, says "Saved. Your targets are updated.", and re-reads the targets. A change made while an earlier one, or the weight, is still being saved waits its turn and is sent next, on top of what was saved before it; the controls are redrawn and the message is said once all are answered. The redraw keeps the focus, the scroll position and a value still being typed, which is saved on leaving its field; so does a redraw of the whole page, such as a lost connection or a reconnect, which saves nothing by itself. A weight typed while the one before it is being saved stays in its field. When only some of them were saved it says "Not every change is saved." with the reason.
- R80. **Your next 7 days** lists each local date from today with its day type, kcal, protein, carbs and fat and a **Fast** tag on a fast day. Above them it says "From 80.0 kg, weighed 20 Dec 2026." and "On a fast day the target counts only if you eat." **History** lists every saved settings version, newest first, with when it was saved, the date it is in effect from and what changed.
- R10. Dates and times are in the profile's time zone; amounts are metric (cm, kg, kcal, g).
- R63. Onboarding, **More** and **Settings** use the kit's classes and both palettes and pass axe at WCAG 2.2 AA in dark and light at 375 and 1440 px; each moves focus to its heading and announces itself.

## SPEC-21 Privacy in Settings: export and erase

The owner takes every record out as one file, erases them whole or by part, and can undo an erase for seven days, from **More** → **Settings** → **Your data**. Built to D5 of `docs/design/2026-12-23-first-release-step3/` (states `data`, `erase`, `erase-ask`, `erased`, `waiting`, `undo-ask`, `undone`, `erase-now`, `erase-stuck` and `again`), which replaces D8 here; the one recorded deviation is the sentence about meals logged since.

- R8. **Export my data** downloads `topend-export-<date>.zip` from `GET /api/nutrition/export` (SPEC-02 R8). A toast reads "Building your export", then "Export ready", or "No export … Try again." when it fails.
- R99. **Your data** says that copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach, and that medication and care are not sent to them.
- R66, R95. Before erasing, the app names what will be erased, offers the export and asks the owner to confirm twice. **Erase my data** opens **Erase your data?** with **What to erase** (Meals, Targets, Medication and care, Everything), names what goes and what stays for the part chosen, and offers **Export my data**. For Targets it says that TopEnd asks for the body data again. For Medication and care and for Everything it says that marks not sent yet are deleted from this device at once and that an undo does not bring them back; a meal not sent yet stays with every part. **Erase meals** (or **Erase targets**, **Erase medication and care**, **Erase everything**) opens a second sheet, for example **Erase your meals?**, which names the day and time until which it can be undone, in the owner's time zone; only its **Erase meals** sends `DELETE /api/nutrition/data/{part}?confirm=<part>`. **Keep my data**, **Close** and Escape erase nothing.
- R9, R105. The result stays until closed. It says what was erased, with counts ("Erased: 12 plans and routines, 12 versions, 8 marks and 2 logged uses."; the plans and routines are those listed right before the erase), "You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.", and for meals and everything the sentence about the copies sent to the AI providers.
- R95. An erase of medication and care, or of everything, drops this device's waiting marks and logged uses and its stored list at once. An erase that did not happen keeps the marks and uses.
- R106. **Erased, can be undone** stands under **Your data** while an erase waits: each erase with its day, the day and time it is deleted for good, **Undo** and **Delete now**. It comes from `GET /api/data/erases`, read each time **Settings** opens, on a reconnect, and with every erase, undo and deletion. When that answer fails, the list last read stays; before the first answer nothing shows.
- R106, AE4, AE6. **Undo** reads the list again, then sends `POST /api/data/erases/{id}/undo`. When something was added since, **Undo the erase?** first names it, for Everything all three together: the newer body data keeps counting, the erased plans come back beside the named ones, and how many meals were logged since and stay. Without that there is no question. Afterwards it says "Undone", what is back and what is still erased, and **Today**, **Plans and care**, **Nutrition** and **Settings** read their records again.
- R106. **Delete now** opens **Delete for good?**, which says it cannot be undone and that the backups are replaced; only **Delete for good** sends `DELETE /api/data/erases/{id}?confirm=<id>`, and the erase leaves the list. When the erase was undone on another device it says so and deletes nothing.
- R105, R106. After any answer other than 200 the app reads the list again and says what it shows: an erase, undo or deletion that goes on by itself says so, in the message and in the list, where it has no buttons; one that did not happen says "The erase did not finish. Nothing is erased. Erase again.", "Not undone" or "Not deleted". Without an answer to either, the message claims neither.
- After an erase, also one that did not finish, every screen drops what it had read and reads it again; an open meal proposal goes only with the meals. On **Nutrition** erased meals and targets never show, and when that read fails it says "Meals could not load."
- After the targets are erased, **Settings** shows "No body data or targets." with **Set up**, which opens the onboarding (SPEC-20) again; **Your data**, with the erases that can be undone, stays available there.
- R106. While an erase of targets or of everything waits, a message stands above the set-up on each of its steps: "You erased your targets on Wed 23 Dec", until when it can be undone (in the device's time zone, as the profile is erased) and **Undo**, which asks first as above and then opens **Today**. It keeps what is typed and the focus when it appears.
- R107, AE2. When no backup copy has reached the storage outside the server for two days, a notice stands under **Your data**: "The backup copy is late", "The last copy outside the server is from Sun 20 Dec. TopEnd keeps trying. Your records on the server are not affected." The day is in the profile's time zone, with its year when that is not this year; when no copy has arrived at all it says "No copy has left the server yet." instead. **Settings** asks `GET /api/data/backup-copy` once each time it opens; it answers `lastCopy` (a time, or null) and `late`, for the owner only (401 otherwise), from the time of the file `last-copy` in the folder `topend.backup.status-dir` (`TOPEND_BACKUP_STATUS_DIR`). With no folder configured, a local run, it is never late. When the answer fails, no notice shows. Built to D5 of `docs/design/2026-12-23-first-release-step3/` (state `copy-late`).
- R63. The section, the list of erases, every sheet, the message above the set-up and the toasts use the kit's classes and both palettes, meet WCAG 2.2 AA in dark and light at 375 and 1440 px, and have targets of at least 44 px. From a window width of 1,200 px the sheets are 460 px wide in the middle of the window, and the toasts 460 px wide at its bottom right; from 900 px a toast stands at the bottom beside the menu, so it covers neither the menu nor the page heading. Two messages at once stand one above the other; the page keeps room for all of them and moves the buttons of **Your data** clear of them, so both stay fully visible (R89). **Close** gives the focus back to the button the message came from, or to the heading when that button is not on screen.

## SPEC-22 Encrypted database

The production database encrypts its own files with a key of TopEnd's own, and the records move into it once, by a deploy (ADR 0019).

- R101. Production runs Percona Server for MongoDB 8.0 with file encryption on `/srv/topend/mongo-encrypted`. The key is the deploy secret `TOPEND_DATA_KEY` (32 bytes in base64), written to a file of mode 600 that only the database and backup containers mount, never into their configured environment. A deploy stops before it touches the running service when the key is missing, is not 32 bytes, or differs from the key the moved database was made with; the database does not start with another key.
- R102. The first deploy that finds no `/srv/topend/status/database-moved` moves the records: it stops the backups, waits for one that runs, and stops TopEnd, so no record is accepted until the move ends. It copies the records without a readable file on the disk and compares the number of records and of indexes of every collection, both ways. When they match it writes `database-moved`; from then on only the encrypted database can start, and later deploys stop nothing for it and do not wait for a running backup.
- R102, AE1. When a record is missing, a step fails or the move is killed before `database-moved` is written, TopEnd starts again on the old database with every record, the encrypted folder is emptied, and the deploy ends red; the next deploy starts the move over. A move killed after `database-moved` is written ends on the encrypted database.
- R102. After the move the old database lies in `/srv/topend/mongo-readable` and the backups taken before it in `/srv/topend/backups-readable`; they stay until the owner agrees to their deletion or erased records are deleted for good (R108 below). A plain file stands at `/srv/topend/mongo`, so an older version of TopEnd cannot start on old or empty data.
- R101. Every backup is encrypted before it is written: `/srv/topend/backups/topend-<UTC time>.archive.gz.gpg`, which `gpg` opens only with `TOPEND_DATA_KEY`. The dump's text is in no file on the way, and the new archive is opened once with the key before it counts. A dump or an encryption that fails leaves no file, deletes nothing and fails the run.
- R103. A browser that asks for `http://topend.app` is redirected to https, and `topend.app` accepts TLS 1.2 or later only. Cloudflare does both, in front of the server: **Always Use HTTPS** is on and the minimum TLS version is 1.2 for the zone, so no file of this repository holds the setting.
- R107. After each daily backup (03:30, up to 15 minutes later) the archives the storage outside the server lacks are copied to a bucket in Oracle's object storage; the server and the bucket each keep their seven newest. A copy is deleted only after the new archive is seen in the bucket, and a rebuilt, empty server deletes none. `/srv/topend/status/last-copy` gets a new time only when a copy arrived; the notice under **Your data** (SPEC-21) reads it. The deploy secrets `TOPEND_COPY_ENDPOINT`, `TOPEND_COPY_BUCKET`, `TOPEND_COPY_ACCESS_KEY` and `TOPEND_COPY_SECRET_KEY` give access; a deploy stops before it touches the running service when one is missing. A deploy that finds no encrypted backup, or no copy yet, takes one with its copy after the health check and ends red when that fails; TopEnd keeps running.
- R107. An erase leaves the backups as they are while its records are set aside. When they are deleted for good, after seven days or by `DELETE /data/erases/{id}` (SPEC-02, R105, R106), one fresh encrypted archive replaces every older one, on the server and then in the bucket. The erase marker, written at that deletion, goes only when both are done; a failed try is repeated a minute later. A daily backup, an erase and the move wait for each other.
- R108, AE3. Deleting erased records for good also deletes every readable backup and, after the move, everything in the old database folder `/srv/topend/mongo-readable`. Before the move it leaves the old database alone, which still holds the records, and empties what a failed move left in the encrypted folder. If a deploy ended red because it could not set the old database aside, this replacement stays unfinished and is repeated until a deploy has set it aside.
- R108. `prove-key`, a step of the workflow `database.yml` that is started by hand from `main`, fetches the newest archive from the bucket and opens it with the secret `TOPEND_DATA_KEY_CHECK`, which the owner fills from the password manager. It loads the archive into a throwaway database in memory, without network, checks that TopEnd's collections are there, and writes the time to `/srv/topend/status/key-proven`. A wrong key, a cut archive, one that does not load or a missing one ends red and writes no proof. It is the restore drill too: a later run keeps the time of the first proof. It refuses before the records have moved.
- R108. `delete-old`, the workflow's other step, empties `/srv/topend/mongo-readable` and `/srv/topend/backups-readable` and touches nothing else. It refuses, and deletes nothing, before the records have moved, without a key proof at least seven days old, when the confirmation is not `delete the old database`, or while the old database or a readable backup is not set aside. Both steps wait for a running backup, erase or move, and their public log says only which step passed or failed.
- R109. `deployment/topend-restore.sh <archive>`, run by hand on the server, replaces the records in production with those of one encrypted backup. It refuses while TopEnd runs. It stops the backup units, waits for a running backup or erase, and opens the archive to its end before it drops anything: another key or a damaged archive leaves the records as they were. Every erase in the backup that is `erasing`, `waiting` or `deleting` gets a new seven days from the restore, and `deleting` becomes `waiting`; one that is being undone goes on being undone. The backup units start again only after a complete load, so an erase marker cannot replace the backups with a half-loaded database; after a failure they and TopEnd stay stopped, and the script says so. It ends by telling the owner to repeat the erases made since that backup, as does the runbook. It prints no record, count or key; the tools' output is in `/srv/topend/restore.log` (mode 600).
- The key and the storage access are files of mode 600 in `/srv/topend/keys`, never in an argument, an output or the containers' configured environment. The backup tools' own output is in `/srv/topend/backups/backup.log` (mode 600).
- The deploy's log says only which step passed or failed: no record, count, password or key. The tools' own output is in `/srv/topend/move.log`, which only the server's TopEnd account can read.

## Design deviations

- R62. The owner approves on production, after the merge, every screen part built as a recorded deviation from the kit. The deviations and who authorised them are listed in `docs/design/2026-12-13-first-release-step1/README.md`; a row marked `pending` there is not yet in the kit.

## SPEC-23 The app's shell: Today first, More with the release

TopEnd opens on **Today**; **More** holds the rest and shows the first release step by step. Built to D5 of `docs/design/2026-12-23-first-release-step3/` (state `more`). **Today** and **Plans and care** are described in SPEC-24.

- R77. The menu holds **Today**, **Nutrition** and **More** (a tab bar with the **+** after **Nutrition** on a phone, the side rail on a laptop). A fresh open and the end of the onboarding land on **Today** with focus on its heading. Each screen starts at the top; a heading that takes focus shows no outline, a control does. The install card and, when the service is out of reach, "TopEnd can’t reach its server." with **Try again** stand on **Today** and **Nutrition**.
- R104. There is no Home screen. **More** lists **Plans and care**, with the count of what runs now ("8 plans and 3 routines", from `GET /api/care/plans`; plans that have ended do not count, and without an answer the band has no count), and **Settings** (SPEC-20, SPEC-21), "Targets, body weight, fasting windows, your data". Beside them on a laptop, below them on a phone, stands **The first release**: "3 of 7 steps are live. Sleep and training come next.", and seven steps with Foundation, Meals and targets, and Medication, supplements and care "Live" (full level), Sleep and training "Next" (level 0.12) and the other three "Ahead" (empty). **Plans and care** and **Settings** keep **More** marked in the menu, and **More** above their heading leads back.
- R88. From an app width of 1,200 px **Today** and **More** fill the window as **Nutrition** and **Settings** do.
- R78. With no connection the installed app opens on **Today** with its menu and says "No connection. Nothing is sent until you’re back online."
- R89. A lost connection and a reconnect keep the control in focus and the scroll position on every screen, onboarding included (SPEC-20); two messages at once never cover the buttons of **Your data** (SPEC-21).
- After signing out, or when the service answers that the sign-in has ended, the screens drop the meals, targets, settings and counts they had read; captures not sent yet stay on the device.
- R78, R96. What the device keeps for **Today** (`web/js/pending.js`; SPEC-24 says how **Today** shows it):
  - A mark or a logged use that waits has one line per item or use, with the time it was made, beside the unsent meals in the device's IndexedDB. A second change replaces the first, and a change back to what the service holds leaves no line. A line that was sent without an answer is not dropped that way: the new state is sent too, under an id of its own that names the one before. A refused line keeps its reason. With device storage off a line waits until the app closes.
  - **Log a meal** and **Nutrition** list unsent meals only, never a mark or a use. Meals that waited in an older version of the app are still listed after the update.
  - The last list read is kept with its own day and the owner's time zone, one list at a time, and none when device storage is off. It is there on its day and the next one. When that next day has ended in the owner's zone, the app removes it: at start before anything is drawn, on return to the app, and by a timer while the app stays open.
  - The list also goes on sign-out and on any 401; marks and uses not sent yet stay.
- R95. All waiting marks and uses, and the kept list, are removed from the device at once by an erase of medication and care or of everything, while waiting meals stay (SPEC-21).
- The service's Content-Security-Policy refuses `style` attributes, so the app has none; the browser tests serve the page with that header, read from `SecurityConfig.java`, and fail on a violation.
- R63. **Today**, **More** and **Plans and care** use the kit's classes and both palettes and pass axe at WCAG 2.2 AA in dark and light; **More** does at 375 and 1440 px.

## SPEC-24 Medication, supplements and care routines

A `care` module beside `nutrition` keeps what the owner plans to take and do, with every version, and knows what is due on a day (ADR 0017). Built so far: the service, with its addresses for plans, days, marks and logged uses. In the app the owner has **Today**, and **Plans and care** with its two forms.

- R30, R32. `POST /care/plans` with `{id, versionId, version}` saves a plan or a care routine. A version holds `from` (its first day), `kind` (`medication`, `supplement`, `routine`), `name`, `purpose`, `note`, `unit`, `doses[]` (`day`, `amount`; the first starts on `from`), `schedule`, `weekdays[]`, `every`, `parts[]` (`part`, optional `time` such as `07:30`), `end` (the last day, optional) and `steps[]` (`id`, `text`, in order). The first day may lie in the past; the plan is then due since that day. A field that does not belong to the kind or the schedule is left out: a routine has no unit and no doses, a medication no steps, an as-needed plan no parts and one dose.
- R31. Every dose after the first is a dose step: its amount holds from its day until the next one. The last day is due, the day after is not.
- R90. `schedule` is `daily`, `days` (with `weekdays`, `MONDAY` to `SUNDAY`), `every` (with `every`, 2 to 90 days) or `need`, which is never due; all but `need` name one or more of `morning`, `midday`, `evening` and `bedtime`. The service sets `countedFrom`, the day "every so many days" is counted from: the first day, and after a change that sets another number of days, or comes from another schedule, the day of that change. A change that keeps the number of days keeps the count.
- R91. `POST /care/plans/{id}/versions` with `{versionId, version}` changes a plan from the version's `from` on. The days before keep the old version, name included. The change replaces every version from its day on and a planned change that has not started. Once a plan has started, a change cannot start before its first day; a plan that has not started is changed as a whole, its first day included. A plan cannot become a routine, nor a routine a plan. Replaced versions stay saved and in the export.
- R92. `POST /care/plans/{id}/stop` with `{versionId, lastDay}` keeps the plan due up to and including `lastDay`, which cannot lie before its first day; dose steps and a planned change after that day no longer count, and from the next day the plan is `ended`. `DELETE /care/plans/{id}?versionId=` removes a plan and answers 204, also when it is unknown or was removed before; a removed plan is in no answer but the export.
- `GET /care/plans` answers `{today, zone, plans[]}` with `today` in the profile's time zone; each plan has `id`, `kind`, `name`, `purpose`, `start`, `ended` and the `versions` that count, oldest first, each with its `versionId` and `countedFrom`. The plan's own name, kind and purpose are those of its last version, a planned change included. Ended plans are listed, removed ones are not. `web/tests/fixtures/care-plans.json` is such an answer, checked against the service.
- The ids come from the device (1 to 64 letters, digits, `-` or `_`). A save answers 201 with `{id, versionId}`, and 200 when the same `versionId` was saved before, which saves nothing new.
- What cannot be saved answers 422 with `{code}` and saves nothing. The code is the field: `from`, `kind`, `name` (1 to 80 characters), `purpose`, `note` (at most 80 each), `unit` (mg, µg, g, ml, IU, tablet, capsule, drop, puff), `amount` (the first dose, above 0), `doses` (a dose step without an amount above 0, not after the first day, after the last day, or on the day of another one), `schedule`, `weekdays`, `every`, `parts`, `end` (before `from`), `steps` (at least one, each with its own id and 1 to 80 characters), `lastDay`, and `id` or `versionId` when malformed or taken. A version or a stop for an unknown, removed or erased plan answers `gone`. Without a profile every address answers 409 with the code `noZone`.
- R33, R82, R98. `GET /care/days?from=&to=` answers `{today, zone, firstDay, next, days[]}` for 1 to 31 days, none ahead of `today`; any other range answers 400 with the code `range`. `firstDay` is the first day of the plan that starts first, null without a plan. `next` is the `name` and `date` of what is due first after today, also from a plan that starts later, null when nothing is due again. Each day has its `date`, `items` and `asNeeded`; yesterday's unmarked items and the share marked are read from the items. `web/tests/fixtures/care-days.json` is such an answer for the drawing's seven days, checked against the service.
- R33, R91. `items` stand in the order morning, midday, evening, bedtime, and within a part in the order the plans were first saved. An item has `plan`, `versionId`, `kind`, `name`, `amount`, `unit`, `part`, `parts` (how many parts of the day the plan has), `time`, `note`, `steps[]` and `mark` (`id`, `state`, `steps`, `madeAt`; null when not marked). A marked item keeps the name, dose, part, time, note and steps it was marked with, also when the plan changed or is no longer due that day; an unmarked one shows the version in force. The items of a removed plan are in no answer.
- R34, R94. `POST /care/marks` with `{id, after, planId, versionId, date, part, state, steps, ageMs}` marks an item `done` or `skipped`, or clears it with `open`, for today or an earlier day. `versionId` is the one the list showed, and the mark is made for that version's dose, also when it arrives after a change. The made time is the service's clock minus `ageMs`, never ahead of now. `after` names the device's previous mark of the item, which then never counts, whenever it arrives; of the others the one made last counts, and of two made at the same time the one saved last. A cleared item reads as not marked, never as skipped.
- R97. For a routine `steps` holds `done`, `skipped` or `open` by step id; a step left out is open, and without `steps` the `state` goes to every step. The mark's `state` is the one all steps share, and `open` when they differ, so "2 of 3 done" is read from the steps.
- R100. A mark answers 422 with `ahead` for a day after today, `notDue` for an item that is not on that day's list, and `gone` for an unknown, removed or erased plan or a version that is not the plan's. A malformed field answers its own name: `id`, `after`, `date`, `part`, `state`, `steps`.
- R93. `POST /care/uses` with `{id, after, useId, planId, versionId, date, time, amount, unit, removed, ageMs}` logs a use of an as-needed plan or routine; the same `useId` with a new `id` changes it, and `removed` takes it away. The records of one use count by the rule of the marks. A use keeps the unit it was logged in; a routine's use has no amount or unit. A use later than now answers 422 `ahead`, one on a day the plan is not offered as needed `notOffered`; a use that stands on that day can still be changed, and a removal is taken on any day. `gone` is as for a mark, and a malformed field answers its own name.
- R93. An as-needed plan or routine is never among the `items`. `asNeeded` lists it on each day it is offered, and on a day it was used although it has ended or is due on a schedule now: `plan`, `versionId`, `kind`, `name`, `amount`, `unit`, `steps[]`, `offered`, `notOffered` (null, or `reason` `ended` with `lastDay`, or `scheduled` with `schedule`, `weekdays` and `every`), `lastUse` (`date`, `time` of the last use before that day) and `uses[]` (`useId`, `id`, `time`, `amount`, `unit`, by time).
- A mark or a use answers 201 with `{id}`, and 200 when the same `id` was saved before, which saves nothing new.
- R99. No plan, routine, mark or logged use is sent to an AI provider: no class of the `care` module may depend on the AI adapters or an AI client, which a test checks. **Settings** says so under **Your data** (SPEC-21).
- R95. Every version, stop and removal is a record of its own in `plan_versions` (`docs/dbml/care.dbml`), never changed, with its author (the signed-in owner's Google `sub`, never a field of the body) and the time it was saved. The export holds them all as `planVersions.json`; `care_marks` and `care_uses` hold every mark and logged use the same way, cleared, changed and removed ones included, exported as `careMarks.json` and `careUses.json`; an erase of `care` or `all` sets all three aside for seven days, in which an undo brings them back, and then deletes them for good, or sooner by `DELETE /data/erases/{id}` (SPEC-02, R105, R106).

**Plans and care** (`web/js/care.js`), under **More**, built to D2, D3 and D4 of `docs/design/2026-12-23-first-release-step3/`:

- R30, R31. The list has the groups **Medication**, **Supplements** and **Care routines**, and **Ended**, folded. A row shows the name, the dose now, the schedule in words ("Every day, in the morning (07:30)"), a planned change with its day, the next dose step, the last day, the first day, the purpose and the note; a routine shows its steps. Without plans it says "Nothing planned yet"; a list that cannot load offers **Load again**; without a connection it says that the plans show when the owner is back online. Without a profile it offers **Set up**.
- R30, R31, R90. **Add medication or supplement** opens one form: kind, name, amount and unit, purpose, note, how often, the parts of the day with an optional clock time, first day, last day and dose steps. The first day is the service's `today` until the owner changes it. **In short** reads the plan back in one sentence as it is filled in, and "Every few days" names the day it is counted from.
- R32. **Add a care routine** opens the same form with steps in place of the amount: add, **Remove** and **Up**. A step keeps its id when it moves or its text changes; empty steps are not saved.
- R91. **Change** opens the form with the plan's latest version. **This change starts on** is today, or the day of a change already planned, and the form names every version the change replaces; **Versions** lists them all. A plan that has not started shows its first day instead and is changed as a whole.
- R92. **Stop** asks for the last day: today, or the first day of a plan that has not started. After that day the plan stands under **Ended**. **Remove**, in the same sheet and under **Ended**, is asked once and takes the plan off the list.
- What needs attention stands at its field, the first such field takes the focus, and a 422 of the service is shown at its field too. While a save runs the form takes no input and no second save. A save, stop or removal that fails says so and keeps what was entered, also through a lost connection; sent again unchanged it carries the same ids, so nothing is saved twice. When a new plan is edited after a save that got no answer, the app first removes the one that may have been saved.
- After a save, stop or removal a message names the plan, also when the owner has left the form meanwhile. Leaving the form drops what was not saved.
- Names, purposes, notes and steps are shown as text, never as markup.

**Today** (`web/js/today.js`), the screen the app opens on, built to D1 of `docs/design/2026-12-23-first-release-step3/`:

- R33, R98. It lists what is due today under **Morning**, **Midday**, **Evening** and **Bedtime**, each item with its dose or number of steps, clock time and note, and reads the last seven days in one request. The service says which day is today. A part whose items are all marked, marks kept on this device included, is folded the next time the day is opened, never while the owner is on it. The ring shows the share marked by part, with a dot at the time of now; with nothing due the screen names the next item and its day, or says that no plan is due again. Without any plan it offers to add one.
- R34, R94, R97. The round check marks an item done, **Skip** marks it skipped, **Undo** clears either; a routine is marked as a whole, or step by step once it is opened, and then reads "2 of 3 done". The change shows at once, is said to a screen reader, keeps the focus on the item and is sent in the background. A mark shows the time it was made, with the date when that was another day. An item without a mark reads "Not marked". Two quick taps are sent one after another, each naming the one before, so the last one counts, also when the first arrives late.
- R82. Yesterday's open items stand under **Yesterday**; one that is marked there stays in place until the screen is opened again.
- R98. Seven bars show the share marked per day and open that day; **An older day** opens any day back to the first plan's start, read alone. No day before that start or after today can be chosen. A mark there counts for that day.
- R93. **As needed** lists the plans and routines that are never due, with the uses of the day or the last one before it. **Log** asks for the amount and the time (a routine only for the time); **Change** and **Remove** stand on each use. A time ahead of now is refused in the sheet.
- R78. A mark or a use that cannot be sent reads "kept on this device" and stands under **Not sent yet** with the time it was made, beside the unsent meals. Nothing there is sent by itself: **Send** and **Send all** do it, a meal through **Log a meal** (**Send all** sends the marks and uses first and then opens the first meal). **Discard** drops the line at once and shows what the service holds. Without a connection **Send** and the other days are off. A 409 `noZone` leaves the line there too.
- R100. What the service refuses stays under **Not sent yet** as "Not accepted", with the reason and only **Discard**; the item shows what the service holds.
- R96. Opened without a connection, or when the server is out of reach, **Today** shows the last list it read. From the next day on it stands under its own day, and a mark there counts for that day. When the list's time is over it leaves the open screen too, with an open sheet, and the screen says "No list on this device"; the unsent lines stay. When the day turns while the screen is open, the new day is read.
- R35. The app sends no reminder and no notification and never asks for permission to.
- When the day cannot be read the screen says so with **Load again**; without a profile it offers **Set up**. Names, notes and steps are shown as text, never as markup.
