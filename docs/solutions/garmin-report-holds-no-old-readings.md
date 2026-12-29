# Postmortem: Body Battery was empty for most of the year

## Symptom

On 2026-12-29, after the first fetch of a year had ended without trouble, 196
nights from December 2025 to July 2026 had no Body Battery, and of the 117
nights since then only 65 had a value at bedtime. Garmin Connect shows Body
Battery for those days.

## Root cause

`GarminClient.batteries` took both values only from the readings of the daily
Body Battery report. Garmin sends that report for older days too, but without
readings, and in many evenings none lies near bedtime. A readable report without
readings is no data, so nothing failed and nothing was logged. `FakeGarmin` gave
readings for every day, so no test asked what happens to an old day.

## Fix

As the last step of a sync, the nights that lack a value are asked for in the
two places where Garmin keeps it as a single number: `endOfDayValue` of the day
before and `bodyBatteryAtWakeTime` of the day. An answered night is marked, so
the asking ends. `FakeGarmin` can answer a report without readings.

"No data" from one address of an outside service is not "the service has none".
After a first fetch, count per month and per field how many records have a value:
a field that stops at one date shows a limit of the source.

Enforced by: api/src/test/java/app/topend/api/wearable/application/SyncScenarios.java
