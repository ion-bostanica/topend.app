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

Enforced by: api/src/test/java/app/topend/api/wearable/adapter/out/garmin/GarminClientTest.java
