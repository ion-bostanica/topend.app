---
answer: Build
reason:
approved_by: Ion Bostanica
approved_on: 2026-12-30
approval_digest: sha256:713bae52016e0758953c69eaa348ae5d81cb84622b8e6e21be4a75ce1667c45e
state: closed
design_manifest: docs/design/2026-12-30-first-release-step5/README.md
---
# Storm: First release step 5, goals, habits and dependency tracking

## Product

The owner sets a goal, a weekly habit or a private track; TopEnd checks what it can from meals, nights and training. The owner logs only what it cannot see: weight, ticks, own numbers, extra training, private entries. A goal says ahead, on track, at risk, off track or stalled. Urges, reminders and advice are left out. Sources: `product.mmd`, `product-failures.mmd`.

## Architecture

Two new parts: goals reads the other features, dependency tracking stands alone and shares only the time zone. Weigh-ins join nutrition, because the food targets use them. Everything lies in the encrypted database, the backups, the export and the erase. Source: `architecture.mmd`.

## Design

Goals gets a tab with weight, goals and habits. Dependency tracking sits under More, always with the text about professional support. "Sleep & training" becomes "Body". 99 states are drawn with invented data, for phone and desktop, dark and light. Sources: the round's own files in `docs/design/kit/step5/`.

## Requirements

- R41. The owner shall be able to define a goal with a measure, a target value, a deadline and a place in the order of goals. A goal either reaches a number by its deadline or keeps a number within a margin the owner types.
- R42. The app shall show for each goal whether it is ahead, on track, at risk, off track or stalled, with the evidence, or "not enough data yet" where the saved data cannot tell.
- R43. The owner shall be able to log body weight, and a goal shall be able to use it as its measure.
- R44. The owner shall be able to define a habit as a measurable condition over a period.
- R45. Where a habit's condition can be checked from saved data, the app shall check it without the owner ticking it, and shall show "not enough data yet" where the saved data does not cover the period.
- R46. The owner shall be able to keep a dependency track as abstinence (time elapsed and milestones) or as reduction (a target per period and the trend against it).
- R47. The app shall present dependency tracking as measurement only and shall point to professional support, offering no treatment and no crisis help.
- R80. The owner shall be able to set the day type for each weekday, the goal phase and standing fasting windows. The targets of a day shall use the latest weigh-in dated on or before that day, else the earliest one, and shall show that weight and its date.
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

## Architecture decisions

- AD1. Weigh-ins are saved one per date and belong to nutrition; the food targets use the latest one (`docs/adr/0023-weigh-ins-are-saved-one-per-date-in-nutrition.md`)
- AD2. Goals read the other features, dependency tracking stands alone, and statuses and streaks are worked out when they are looked at, never saved (`docs/adr/0024-goals-read-the-other-features-dependency-tracking-stands-alone.md`)

## Parts

- goals module in the API (goals, habits, what they are measured by): new
- dependency module in the API (tracks and uses): new
- Goals screen: new
- Dependency tracking screen: new
- nutrition module in the API (weigh-ins, the weight the targets use): changed
- wearable and care modules in the API (what goals may read, shared helpers moved out of care): changed
- data module in the API (two more parts to export and erase): changed
- Today, Settings, Nutrition, More, the menu and the unsent entries: changed
- Privacy page: changed
- Encrypted database: changed, by the new records only
- Backups, restore, the target formula, the Garmin sync, meals and AI, sign-in: unchanged

## Screens

- D1. Goals: the weight, the goals, the habits, one goal, one habit (`goals-375-dark.png`, `goal-375-dark.png`, `habit-375-dark.png`)
- D2. Log a weight, a number or a session; make and change a goal or a habit (`weigh-375-dark.png`)
- D3. Dependency tracking (`track-375-dark.png`)
- D4. Today, More, Settings and erase, Nutrition's weight, the menu (`today-375-dark.png`, `today-offline-375-dark.png`)

## Warnings

- Data: "Erase everything" and "Erase targets" now remove the weigh-ins too.
- Data: the export file holds the private entries in readable form.
- Data: a goal, habit or track that is removed leaves the screens, but stays saved and in the export until its part is erased.
- Data: a private entry made without a connection lies on that device with its name, not encrypted by TopEnd, until it is sent or discarded.
- Changed rule: body weight is no longer typed in Settings; it is logged under Goals or on Today.
- Assumed: a day's meals count once the day is over and has at least one meal.
- Assumed: an unmarked plan or routine is unknown, not missed.
- Assumed: a complete day without a recorded session counts as none.
- Assumed: a goal's result uses the last 14 days, 28 for training.
- Assumed: the smallest useful step is 0.5 kg for weight and similar small steps elsewhere.
- Not included: urges and triggers.
- Not included: reminders.
- Not included: training the watch missed as a real entry with calories.
- Not included: vitamins and minerals as a goal.
- Not included: charts across goals and predicted dates (step 7).
- Not included: sending any of these records to AI.
- Not included: a weekly maximum in a habit.
- Not included: opening Goals or Dependency tracking without a connection.
- Not checked: the statuses on the owner's real records.
- Not checked: the support text by a health professional.
- Not checked: how fast Goals opens on production with a long history.
- Not checked: which activity kinds the watch sends.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). Two new modules, `goals` and `dependency`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`). `goals` reads `nutrition`, `care` and `wearable`; `dependency` takes only the time zone from `nutrition`; nothing reads either but `data`.
- **Where** — `api/src/main/java/app/topend/api/goals/**`, `api/src/main/java/app/topend/api/dependency/**` and their tests; `api/src/main/java/app/topend/api/nutrition/**` (weigh-ins); `api/src/main/java/app/topend/api/data/**` (two parts); `docs/dbml/**`; `web/js/**`, `web/css/kit.css`, `web/sw.js`, `web/privacy.html`, `web/tests/**`.
- **Reuse** — Body weight of a day (`BodyWeightPort.java:9`): keep the port, give it a new implementation. Every `Records` bean is exported and erased (`Records.java:13`): follow. Record made on a device (`DeviceRecord.java:29`, `DeviceIds.java:8`, `SavedTimes.java:7`): move to a shared package. Zone from the profile (`ProfileOwnerZone.java:13`): follow. Unsent entries (`web/js/pending.js:133`): extend.
- **Debt** — `web/js/shell.js:29`, `web/js/settings.js:35`, `web/js/onboarding.js:28` — own copies of the escape function that `web/js/log.js:28` exports — one helper — TopEnd
- **Verdict** — `placed`

## Later

None.

## Answers

- 2026-12-29 and 2026-12-30, the seven questions before the drawing: `answers.md`.
- 2026-12-30 — Build — "Build"

## Plans

| Plan | IDs | State |
|---|---|---|
| `docs/plans/2026-12-30-001-feat-weigh-ins-goals-habits-plan.md` | R43, R80, R129, R130, R41, R42, R131, R132, R133, R134, R135, R136, R137, R44, R45, R138, R139, R140, R141, R142, R143, R150, R151, R152, R153, R154, R155, R156, R157, R159, AD1, AD2, D1, D2, D4 | shipped |
| `docs/plans/2026-12-30-002-feat-dependency-tracking-plan.md` | R46, R47, R144, R145, R146, R147, R148, R149, R158, R150, R151, R152, R153, R154, R155, R156, R157, R159, AD2, D3, D4 | shipped |

## Permanent documents

- Functional spec: [docs/specs/topend.md](../../specs/topend.md)
- AD1: [docs/adr/0023-weigh-ins-are-saved-one-per-date-in-nutrition.md](../../adr/0023-weigh-ins-are-saved-one-per-date-in-nutrition.md)
- AD2: [docs/adr/0024-goals-read-the-other-features-dependency-tracking-stands-alone.md](../../adr/0024-goals-read-the-other-features-dependency-tracking-stands-alone.md)
- Designs: [docs/design/2026-12-30-first-release-step5/README.md](../../design/2026-12-30-first-release-step5/README.md)
