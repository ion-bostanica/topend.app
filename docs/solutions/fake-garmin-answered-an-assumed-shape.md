# Postmortem: the fake Garmin answered an assumed shape

## Symptom

On 2026-12-28, right after the Garmin connection was deployed, a real key typed
into Settings ended in "Garmin could not be reached". Every test was green and
the server log had no line about it.

## Root cause

`GarminClient.exchange` parsed the answer to the token request as a JSON object
with `access_token`. Garmin answers the bare JWT as plain text, so every
accepted key counted as unreachable. `FakeGarmin` answered the same assumed
JSON, so client and fake agreed with each other and not with Garmin. The
research note described the request but not the shape of its answer.

## Fix

The token is the stripped text of a 2xx answer, when it has the characters of a
bearer token (RFC 6750); an empty answer, a page or JSON is still unreachable.
That case now leaves one log line with the status only. `FakeGarmin` answers a
bare JWT as `text/plain`, and both `Accept` headers are those of Garmin's own
client.

A fake of an outside service takes its answers from the service's own client or
a recorded answer, and the research note names that source.

Enforced by: api/src/test/java/app/topend/api/wearable/adapter/out/garmin/GarminClientTest.java
