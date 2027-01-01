---
answer: Build
reason:
approved_by: Ion Bostanica
approved_on: 2026-12-31
approval_digest: sha256:f13704f2e252afe01dd63795363aa50aae0c682cebbb25a617513c4b685a5459
state: closed
design_manifest: docs/design/2026-12-31-first-release-step6/README.md
---
# Storm: First release step 6, training and day plans

## Product

The owner sets rules and asks for a week or for today. The AI writes a plan from the records, the app checks it against the rules before anyone sees it, and the owner confirms, edits or rejects. A confirmed plan sets the food targets of its days. Chat, reminders, meals in the plan and sessions on the watch are left out. Sources: `product.mmd`, `product-failures.mmd`.

## Architecture

One new part, planning, writes a plan as a saved request, so it goes on when the app is closed. Its rules are checked in code. It cannot reach medication, care or dependency tracking; the app puts those beside the sessions itself. OpenAI gets one model for meals and one for plans. Source: `architecture.mmd`.

## Design

The week plan opens Body, starting with today; the day plan opens from Today and shows sessions and saved items in order of time. Rules have a list and a form. 103 states are drawn with invented data, for phone and desktop, dark and light. Sources: the round's own files in `docs/design/kit/step6/`.

## Requirements

- R48. When the owner asks, the AI shall write a training plan for the week and a day plan for today from the saved records.
- R49. The app shall hold the owner's plan rules: their priority order; hard rules of fixed types that the app checks itself, each with the owner's values (such as no two hard days in a row, rest days, a maximum of sessions per week, no session inside a time window); and free-text rules, sent to the AI as guidance and shown as not checked by the app. Each plan shall list which rules were checked and which were guidance only.
- R50. If an AI-written plan breaks one of the owner's hard rules, then the app shall not show it and shall have it written again, at most three times. While a plan is rewritten the app shall say that the plan is being written. After the third failure the app shall show no plan and shall name the rule that kept failing.
- R51. Each planned session shall say which goal it serves.
- R52. The owner shall be able to confirm, edit or reject a plan, and only a confirmed plan shall be saved as the plan.
- R75. A day plan shall schedule only the sessions it proposes and the items already in the owner's plans and routines. It shall add no substance and change no dose, and the check in R50 shall reject a plan whose medication or supplement items differ from the saved plans.
- R83. If the owner's edit to a plan breaks a hard rule, then the app shall name the rule and still let the owner confirm, and the saved plan shall keep which rule was overridden and when.
- R160. When the owner asks for a week plan, the app shall let them choose this week from today on or next week, a week being Monday to Sunday in the profile's time zone. A day plan is for today only.
- R161. A plan shall give each of its days no session or up to three, each with its kind, start time, length, effort (hard or easy), a reason in at most 160 characters, and the goal or habit it serves. A day with a hard session is a Hard day, a day with only easy sessions an Easy day, and a day without one a Rest day.
- R162. The app shall let a session name an active habit in place of a goal. If the owner has no active goal and no active habit that may be sent (R163), then the app shall write no plan and shall offer to make one; when the only ones are measured by a medication, supplement or routine, it shall say why they do not count.
- R163. When a plan is written, the service shall send the AI provider only: active goals and habits with their results, weigh-ins, nights with their recovery measures, recorded activities, food totals and targets per day, day types, fasting windows, the plan rules and the confirmed plan. It shall send no medication, supplement, care routine, mark, dependency track or use, no meal or food name, and no goal or habit that is measured by a medication, supplement or routine.
- R164. From the release that can send these records, the Settings text and the privacy page shall name what is sent for a plan, that it is sent only when the owner asks for one, and that medication, care and dependency tracking are never sent.
- R165. Each plan shall name the kinds of records it was built from, with their days and number, and the goals and habits by name.
- R166. When the owner leaves the screen, the service shall go on writing, and the app shall show the plan, or that it is still being written, on any device they open next. While a week plan or a day plan is being written, a second request for the same kind shall lead to the running one.
- R167. If one answer of the AI takes longer than 60 seconds, a request longer than five minutes, or the service restarts in between, then the app shall say that no plan was written and why, and shall offer to try again.
- R168. An answer of the AI that lacks a day, names a goal or habit that is not active, or has a session that starts before the time of asking or runs past midnight shall count as broken under R50 and shall be named as "the plan was not complete" if it keeps failing.
- R169. Each plan shall show which AI model wrote it, how long that took and how many times it was written.
- R170. The app shall check four types of rule: no two hard days in a row; rest days, as a least number per week, as fixed weekdays or both; a largest number of sessions per week; and no session between two clock times, on every day or on chosen weekdays. A window over midnight belongs to the weekday it starts on, and the form shall say so.
- R171. The app shall check a plan together with the confirmed days around it: the week from Monday to Sunday for the numbers per week, and the day before and after for hard days. Where a day of the week is covered by neither, the least number of rest days shall be taken in proportion to the covered days, rounded down, and the largest number of sessions shall stay as it is. A rule shall count as broken only by what the new or changed sessions break or make worse, so a rule the owner overrode on another day does not refuse a plan for today.
- R172. The owner shall be able to add, change, order and remove rules. A saved plan shall keep the rules as they were when it was checked, and a changed rule shall change no saved plan.
- R173. If more than one hard rule kept failing, then the app shall name the first in the owner's order. All hard rules shall hold whatever their order; the order tells the AI which guidance matters more.
- R174. The owner shall be able to add, change and remove sessions in a plan before and after confirming it, from today on; a change to a confirmed plan is a new version and the earlier ones stay saved.
- R175. When the owner confirms a week plan, it shall replace the confirmed plan of its days from today on and leave earlier days as they were. Today's confirmed sessions that start before the time of asking shall stay in every new plan, and shall count in its day type and its rules.
- R176. An unconfirmed plan shall wait until the owner answers it, asks for a new one of its kind, or its last day is over; then no screen shows it.
- R177. The owner shall be able to remove a confirmed plan from today on.
- R178. If a week plan, a day plan or a rule was changed, replaced or removed on another device, then the app shall refuse to save over it and shall show the present one.
- R179. The app itself shall list today's medication, supplements and routines in the day plan, at their saved part of the day and time and with their saved dose, as they are when the plan is looked at. They cannot be changed there, and as-needed plans are not listed.
- R180. When a day plan differs from today's session in the confirmed week plan, it shall name the change and the reason, and confirming it shall change today in the week plan. Today has one confirmed plan: the last confirm, change or removal, from Body or from Today, sets it for both.
- R181. The food targets of a day in a confirmed plan shall use that plan's day type, and Nutrition shall say so; any other day shall use the fixed week in Settings. A plan confirmed, changed or removed shall change no food target of a day that is over. Erasing plans is the exception: every day follows Settings again until the erase is undone, and the erase text shall say so.
- R182. When a planned day is over, and today as training comes in, the plan shall show what was recorded that day beside its sessions, and shall not call a session done or missed. It shall say "Nothing recorded" only for a day whose data are complete, and otherwise "Nothing from your watch yet".
- R184. Body shall show the week plan above the recorded training and lead to the plan rules. Today shall show today's planned sessions and offer the day plan.
- R185. The export shall include every plan request, plan version and rule version. The app shall erase plans and rules as one part, with the seven days to undo of the other parts, and "Everything" shall include them. An erase of either shall end a plan that is being written, and nothing of it shall be saved.
- R186. A plan shall keep the goal or habit a session serves by reference, not by name; when that goal or habit was removed or erased, the plan shall say it is no longer there.
- R187. If there is no connection or the service cannot be reached, then the app shall say that plans need a connection and shall keep nothing of a plan on the device.
- R188. The log shall hold only numbers about a plan request: time, tokens, how many times it was written, and the type of a rule that failed.
- R189. Meals and plans shall work on OpenAI again, on a model OpenAI still serves (issue 22).

## Architecture decisions

- AD1. Planning is a module of its own; it reads goals, nutrition and sleep and training, and never medication, care or dependency tracking (`docs/adr/0025-planning-is-its-own-module-and-never-reads-care.md`)
- AD2. A plan is a saved request the service works on by itself, and code checks the rules (`docs/adr/0026-a-plan-is-a-saved-request-checked-in-code.md`)
- AD3. On OpenAI, meals and plans each name their own model (`docs/adr/0027-openai-model-per-feature.md`)
- AD4. A confirmed plan sets the day type before the week in Settings does (`docs/adr/0028-a-confirmed-plan-sets-the-day-type.md`)

## Parts

- planning module in the API (rules, requests, plans, the rule check, the AI writers): new
- Week plan and Plan rules in Body: new
- Day plan on Today: new
- nutrition module in the API (day type from a plan, the OpenAI model for meals, shared AI helpers moved out): changed
- data module in the API (one more part to export and erase): changed
- Body, Today, Nutrition, Settings, More: changed
- Privacy page: changed
- OpenAI and Claude: changed, they receive more kinds of records
- Encrypted database: changed, by the new records only
- goals, wearable: unchanged, read by one more module
- care, dependency, backups, restore, the Garmin sync, sign-in: unchanged

## Screens

- D1. The week plan in Body (`week-proposal-375-dark.png`, `week-confirmed-375-dark.png`, `no-plan-375-dark.png`)
- D2. Plan rules (`rules-375-dark.png`)
- D3. Plan my day, on Today (`today-375-dark.png`, `day-plan-375-dark.png`)
- D4. Nutrition, Settings, erase, privacy page, More

## Warnings

- Access: health records other than meals leave the server for the first time: goals, habits, weight, sleep, training and food totals go to the AI provider when the owner asks for a plan. The provider keeps them for up to 30 days against abuse and does not train on them.
- Access: a goal or habit is sent with its name as typed; a name that holds a medicine goes along.
- Cost: a plan can take up to four AI answers. The price of a plan is not measured yet.
- Conflict with an answer: past days keep their food targets when a plan is changed or removed, but erasing "Plans and rules" returns past days to Settings too, until the erase is undone.
- Changed rule: a session may serve a habit in place of a goal.
- Changed rule: goals, habits, weight, sleep and training were promised never to go to an AI provider; Settings and the privacy page change in the same release.
- Changed rule: nothing but goals could read sleep and training, and nothing could read goals; planning now may.
- Has to wait: running both features once on OpenAI needs its key, which only production has; a short switch in production or a changed workflow file is asked for when it comes.
- Assumed: an AI answer may take 60 seconds and a request five minutes; a deploy in between ends it.
- Assumed: 14 days of nights and food and 28 days of activities and weigh-ins are enough for a plan.
- Assumed: a day has at most three sessions, and a session ends before midnight.
- Assumed: a removed goal or a changed rule changes no saved plan.
- Assumed: the medication check of the plan holds because the AI never sees or returns such items.
- Assumed: age, sex and height are not sent.
- Not included: chat or a note with a request.
- Not included: reminders, and a new plan by itself after a missed session.
- Not included: meals inside the day plan.
- Not included: plans without a connection.
- Not included: sending sessions to the watch.
- Not checked: how good the plans are on the owner's real records.
- Not checked: the two OpenAI models, read about but not run.
- Not checked: what the AI writes as a reason; only its length is limited.
- Not checked: the screens on a real phone, with a screen reader, and at 2550 px.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). One new module, `planning` (`docs/adr/0010-hexagonal-per-feature-modules.md`). It reads `goals`, `nutrition` and `wearable` through outgoing adapters and fills one outlet of `nutrition`; only `data` reads it.
- **Where** — `api/src/main/java/app/topend/api/planning/**` and its tests; `api/src/main/java/app/topend/api/ai/**` (shared helpers); `api/src/main/java/app/topend/api/nutrition/**`; `api/src/main/java/app/topend/api/data/**`; `api/src/main/resources/application.yaml`; `docs/dbml/**`; `web/js/**`, `web/css/kit.css`, `web/privacy.html`, `web/tests/**`.
- **Reuse** — Energy recorded on a day (`ActivityEnergyPort.java:10`): follow for the planned day type. The AI call with its round meter and the removal of thinking (`ExtractionAgent.java:113`): move to a shared package. Every `Records` bean is exported and erased (`Records.java:13`): follow. The step an erase tells a feature of (`EraseSteps.java`): follow to end a running request. Goals and habits with their results (`StandingsUseCase.java`): use as they are. The order of goals (`OrderStore.java`): follow for rules.
- **Debt** — `None.`
- **Verdict** — `placed`

## Later

None.

## Answers

- 2026-12-31, the seven questions before the drawing: `answers.md`.
- 2026-12-31 — Build — "Build"

## Plans

| Plan | IDs | State |
|---|---|---|
| `docs/plans/2026-12-31-001-feat-training-and-day-plans-plan.md` | R48, R49, R50, R51, R52, R75, R83, R160, R161, R162, R163, R164, R165, R166, R167, R168, R169, R170, R171, R172, R173, R174, R175, R176, R177, R178, R179, R180, R181, R182, R184, R185, R186, R187, R188, R189, AD1, AD2, AD3, AD4, D1, D2, D3, D4 | shipped |

## Permanent documents

- Functional spec: [docs/specs/topend.md](../../specs/topend.md)
- AD1: [docs/adr/0025-planning-is-its-own-module-and-never-reads-care.md](../../adr/0025-planning-is-its-own-module-and-never-reads-care.md)
- AD2: [docs/adr/0026-a-plan-is-a-saved-request-checked-in-code.md](../../adr/0026-a-plan-is-a-saved-request-checked-in-code.md)
- AD3: [docs/adr/0027-openai-model-per-feature.md](../../adr/0027-openai-model-per-feature.md)
- AD4: [docs/adr/0028-a-confirmed-plan-sets-the-day-type.md](../../adr/0028-a-confirmed-plan-sets-the-day-type.md)
- Designs: [docs/design/2026-12-31-first-release-step6/README.md](../../design/2026-12-31-first-release-step6/README.md)
