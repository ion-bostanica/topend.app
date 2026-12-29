# Research: how TopEnd reaches Garmin (2026-12-28)

Nothing here was tested with a real Garmin account yet.

## Official Personal API (live since 2026-10-20)

- For "individual Garmin users who want programmatic access to their own data"; personal and non-commercial use only. No application or approval. https://developer.garmin.com/gc-developer-program/personal/personal-faq/
- The owner makes a key in Garmin Connect on the web, Settings, Personal API Key (https://connect.garmin.com/app/settings/personalApiToken). It is shown once and lasts 30, 90 or 180 days or one year. Garmin mails a reminder about a week before it ends. Deleting it there revokes it. Making a new one means deleting the current one first (third-party report).
- `POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token` with `Authorization: ApiKey <key>` answers an access token valid for 24 hours at most. The body is the bare token (a JWT) as plain text, not JSON: Garmin's own client takes the stripped text of the answer (`obtain_token` in `src/garmin_personal_api/auth.py`) and sends `Accept: */*` here, and `Accept: application/json` with every data call. There are no refresh tokens: ask again with the key.
- Data calls are GET with `Authorization: Bearer <token>`, pull only.
- The FAQ allows storing the data for personal use and leaves its security to the user. It neither forbids nor clearly allows sending it to an AI provider: the user is responsible for how that provider uses it.
- Garmin's own client, Apache-2.0, Python: https://github.com/garmin/connect-personal-api-python
- The full OpenAPI 3.0.1 file is inside the page https://developer.garmin.com/gc-developer-program/personal/swagger-docs/ (28 paths, 112 schemas).

### What it offers for R36 to R39

A day without data is a row whose fields are all null, `calendarDate` too, in the sleep and the daily summaries lists (HealthLog, an open-source client used on real accounts, `src/lib/garmin/map.ts` and `wire-types.ts`; as reported on 2026-12-28, not seen in an answer here).

The column names of a Body Battery report (`bodyBatteryValueDescriptorDTOList`) can be missing. Its rows are then `[timestamp in ms, level]` (philipphertweck/FitCoach `mappers.ts`, eye1/ai-garmin-trainer `official-normalize.ts`, davadev/Garmin-Health-Sync `garmin-mapper.ts`, open-source clients; as reported on 2026-12-28, not seen in an answer here).

| Need | Endpoint | Range per call |
|---|---|---|
| Sleep: start, end, deep, light, REM, awake, naps, score, SpO2, respiration, stress | `/sleep-service/sleep/dailySleepSummariesByDate` | 31 days |
| HRV of the night, weekly average, baseline, status | `/hrv-service/hrv/daily/{from}/{to}` | not stated |
| Body Battery on waking (`bodyBatteryAtWakeTime`) | `/usersummary-service/usersummary/daily?calendarDate={date}` | 1 day |
| Body Battery at bedtime (`bodyBattery.endOfDayValue`, "Latest Body Battery value prior to sleep", with the day before the night ends) | `/usersummary-service/v2/dailysummaries` | 1 year |
| Body Battery readings of the day (`bodyBatteryValuesArray`; the one nearest the start of the night is "at bedtime") | `/wellness-service/wellness/bodyBattery/reports/daily` | 31 days |
| Proof that the watch sent data for a day (`includesWellnessData`) | `/usersummary-service/v2/dailysummaries` | 1 year |
| Resting heart rate, active calories, stress of the day | `/usersummary-service/v2/dailysummaries` | 1 year |
| Activities: type, start, duration, distance, calories, resting calories, heart rate, training load, training effect, zones | `/activitylist-service/activities/search/activities` | pages, 99 by default |
| VO2 max | `/metrics-service/metrics/maxmet/daily/{from}/{to}` | not stated |

The Body Battery report holds no readings for older days: on 2026-12-29 no night before August 2026 had a value from it. Whether the other two fields go back further was not seen in an answer. Their names and `calendarDate` were read on 2026-12-29 in the copy of Garmin's OpenAPI file that the npm package `@likenttt/connect-personal-api-ts` 0.1.0 carries (`spec/openapi.json`), because Garmin's page could not be reached from the build.

### What it does not offer

- Training Readiness, Training Status and acute or chronic load: no path and no field in the file.
- Sleep stages as a timeline through the night: only the minutes in each stage.
- Not stated: rate limits in numbers, how far back it answers.

## Unofficial sign-in (what decision 8 assumed)

- python-garminconnect 0.3.23 (2026-12-24) signs in with user name, password and one-time code through the mobile app's sign-in. It broke in March 2026; its mobile path was repaired on 2026-10-23. garth, which most older tools used, is given up: "New logins will not work."
- It needs Python and a library that imitates a phone's TLS. Garmin blocks clients by fingerprint and address; whether it blocks a data centre is not stated anywhere.
- It would hold a password-grade session on the server.
