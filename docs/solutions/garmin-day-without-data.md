# Postmortem: one day without sleep made every night unreadable

## Symptom

On 2026-12-28 the first sync with a real Garmin key ended with "Sleep and Body
Battery could not be read". The log said only that sleep came in an unexpected
shape. The page said at the same time that today and yesterday were here.

## Root cause

`GarminClient.nights` read `calendarDate` of every row first and rejected the
whole list when it was missing. For a day without data Garmin sends a row whose
fields are all null, the date too, so one such day hid up to 31 days and no
later sync could pass it. `restingHeartRates` had the same first line.
`FakeGarmin` leaves a day without data out, so no test met such a row. The
production answer was not seen, because it is health data: the all-null row is
what another open-source client documents, and the best explanation.

Two faults beside it: the token was asked for once, although Garmin's token
service answers 504 now and then, and the page took a saved day for a day that
came whole.

## Fix

A row needs its date only when it carries a measure; without one it is a day
without data and is passed over. A measure without a date is still an unexpected
shape. The log line names the field that did not fit, never its value, so the
next mismatch is found from the log. The token is asked for up to three times on
a 5xx or no answer, never again on a 4xx. The page names the missing measures.

For a list of days from an outside service, test the day without data as that
service sends it, and let the reader's error name the field.

## The same fault again: Body Battery

Later that day the nights were read and Body Battery was not. The reader of its
reports demanded both column names from `bodyBatteryValueDescriptorDTOList` for
every report with rows, and Garmin does not always send them, so one report
failed all of them. The answer was not seen here either; other open-source
clients handle a missing list. `BodyBatteryReport` now passes over a report
without any level before it looks at the names, recognises the columns from the
rows when there is no doubt, and otherwise logs the structure without a value.
The other readers were checked with it: a null row, a null `hrvSummaries` and a
heart rate variability row with a status only count as no data.

When one reader of a service is fixed for a day without data, check every other
reader for what it demands before it knows that the day has data.

Enforced by: api/src/test/java/app/topend/api/wearable/adapter/out/garmin/GarminClientTest.java
