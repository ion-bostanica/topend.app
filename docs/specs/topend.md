# TopEnd — functional spec by feature

One section per feature. SPEC-01 and SPEC-02 are built (`api/`, tag `0.2.0`). SPEC-03 onward are
the requirement areas of the product vision in `docs/FUNCTIONAL_SPEC.md`, not built yet; each
requirement keeps its id there, where the full text, rationale and non-functional requirements live.

## SPEC-01 Meal photo or words to nutrition proposal

An AI agent identifies the foods on a meal photo or in the owner's own words, resolves each against USDA FoodData Central through a tool it calls, and returns a structured nutrient proposal, stored as unconfirmed (SPEC-03).

- R1. `POST /nutrition/proposals` takes a multipart `photo` part (and an optional `takenAt` ISO instant) or JSON `{text}`, and answers 201 with the proposal: `id`, `source` (`photo` or `typed`), `provider`, `model`, `durationMs`, `tokens`, `items` (name, `fdcId`, quantity, unit g or ml, liquid flag, kcal, macros, micronutrients, 0..1 confidence), `totals` (kcal, protein, carbs, fat), overall `confidence`, `photo` (the URL of the reduced copy, or null), `text`, `status: unconfirmed`, `takenAt` and `createdAt` (plan R15, R17, R23, R24).
- R2. A multipart request without a `photo` part, or blank `text`, answers 400; a photo over 10 MB answers 413 (ADR 0013). No food found answers 201 with no items; an AI call past 60 seconds answers 504 and stores nothing (plan R70).
- R3. The agent calls `searchFoods` once with every food it sees and gets up to three candidates per food (fdcId, description, per-100 g/ml values of the nutrients the proposal uses); the model returns only name, `fdcId`, quantity, unit, liquid flag and confidence. A food with no match, or an `fdcId` the tool did not return, keeps `fdcId` null and zero nutrients for the owner to fix (FR-NUT-2).
- R4. The service, not the model, computes the totals for the estimated quantity from the picked candidate: FDC value per 100 g or ml × quantity / 100, rounded to 0.01. Micronutrients are iron, calcium, potassium, sodium and vitamin C (MG), where FDC has them.
- R5. The provider is `spring.ai.default` (`anthropic` or `openai`); both run the same tool, the same instructions and the same output schema for a photo and for typed words (ADR 0001, ADR 0012). The instructions are the system message; on Anthropic the system message and tool definitions are prompt-cached.
- R6. Tokens per model call are counted in the `gen_ai.client.token.usage` metric (tagged by provider, model and token type), read at `/actuator/metrics`, which needs the owner's sign-in. Each proposal also stores the model that answered, the tokens summed over every round of the tool loop, and the time the service measured around the call (plan R17).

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

- R1. `POST /nutrition/meals` takes JSON `{proposalId, eatenAt, items}` (the proposal's item shape, as confirmed or edited) and answers 201 with the meal: `id`, `proposalId`, `source` (the proposal's), `author`, `eatenAt`, `version` 1, `items`, `totals`, `aiError`, `createdAt`, `changedAt` null, `deleted` false. The proposal becomes `confirmed` (plan R13, R14).
- R2. An empty or missing item list, or a missing `proposalId`, answers 400; an unknown proposal 404; a proposal already confirmed or rejected 409. A missing `eatenAt` is the time of the call.
- R3. `POST /nutrition/proposals/{id}/reject` answers 204 and keeps the proposal as `rejected`.
- R4. `PUT /nutrition/meals/{id}` with `{eatenAt, items}` saves the next version and answers it with `changedAt`; `DELETE /nutrition/meals/{id}` saves a deleted version and answers 204. Earlier versions are kept; a deleted meal leaves day totals and AI-error averages but stays stored; changing a deleted meal answers 409 (plan R85, AE14).
- R5. The author of every proposal, meal and version is the signed-in owner's Google `sub`, never a field of the body; the source is `photo` or `typed` (plan R7, R68).
- R6. `GET /nutrition/photos/{id}` answers the reduced copy as `image/jpeg`: long edge at most 1,280 px, re-encoded as JPEG; the original upload is never stored. A format the service cannot read is kept as sent, which the app already reduces to such a JPEG (plan R86).
- R7. The stored shape is `docs/dbml/nutrition.dbml`: collections `proposals`, `photos`, `meals` (latest version) and `meal_versions` (append-only).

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
- FR-NUT-5. Derive daily calorie and macro targets from body mass, training load, day type and goal phase, fasting windows included.
- FR-NUT-6. Keep a supplement and medication register with schedules, tapering and adherence.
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
- Says no data is sold or shared with third parties, and data stays on the owner's server with daily backups.
- Points to the support email on the consent screen for contact.

## SPEC-18 Log a meal in the app

The owner logs a meal from a photo or in plain words, waits on screen, checks the AI's proposal and adds it to today; a capture made without a connection is kept on the device. Built to D6 (Log) with two recorded deviations: the owner waits on screen (decision 29) and types the meal in free words (decision 35).

- R23, R24. The **+** (bottom of the screen on a phone, in the side rail on a laptop) opens **Log a meal**. **Take or choose a photo** picks or takes a photo; the device reduces it to a JPEG with a long edge of at most 1,280 px and sends it with its capture time to `POST /api/nutrition/proposals`. **Or type the meal** sends the words (for example "two eggs and toast") to the same call; the proposal has the same shape.
- R71. The capture time is the photo's EXIF time (its offset when the camera wrote one, else the owner's time zone), else the file's time; a typed meal's time is when it was typed. **Check the proposal** shows it as **Meal time**, which the owner can change; the meal is stored with the time shown when it is added.
- R70, R17. While the AI reads, the screen shows the elapsed seconds against the 60-second limit. The proposal call waits up to 60 seconds. A 504 or no answer within 60 seconds shows "The AI took too long", any other failure "The AI could not read it", a proposal with no items "No food found"; each keeps the photo or words and offers **Try again** and **Type it instead**. A proposal over 5,000 ms or 15,000 tokens is not a failure: **Working and cost: over its top end** opens the time and tokens as two levels against their top ends with what went over ("Over its top end by 1,000 tokens and 3.0 s."); otherwise it reads "Inside both top ends."
- R25. **Check the proposal** lists each item with its USDA FoodData Central id, its portion in g or ml (an AI guess until changed: "AI guess. Sure of this", "Changed by you. The AI guessed 100 g") and **Remove**. **Add a food the AI missed** takes plain words, reads them through the same proposal call and adds the foods it finds as "Added by you". The totals (energy, protein, carbohydrate, fat) are summed by the app from the AI's values scaled to each portion. When today's target is known, the day's energy level stands above the proposal with the meal shown as proposed, not counted. **Add to today** sends `POST /api/nutrition/meals` with the proposal id, the meal time and the checked items, then shows **Added to today** with the meal, its macros, its time and **Working and cost**; **Done** returns to the opening screen, **Log another** starts again. **Discard** sends `POST /api/nutrition/proposals/{id}/reject` and returns to **Log a meal**; nothing is counted.
- R78. With no connection, or when the service cannot be reached (no answer, 502 or 503), the app says "No connection. Your meal is kept on this device until you send or discard it.", keeps the photo or words with their time in the device's IndexedDB, and lists them under **Not sent yet** on **Log a meal**, after a reload too, with **Send** and **Discard** for each. A sent capture leaves the list once its proposal arrives.
- R10. Times show in the owner's time zone from `GET /api/nutrition/profile`, else the device's; amounts are metric (kcal, g, ml).
- R63. The screens use the kit's classes and both palettes and pass axe at WCAG 2.2 AA in dark and light, at 375 and 1440 px; each new screen moves focus to its heading and announces its state.
