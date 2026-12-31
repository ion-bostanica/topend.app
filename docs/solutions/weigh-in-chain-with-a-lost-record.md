# Postmortem: a weigh-in was refused because the one before it was lost

## Symptom

A weigh-in was moved from 20 to 21 Dec and the answer got lost. The next weight
for 21 Dec never arrived. The third was refused as "removed, moved or erased
since", and the app offered only **Discard**. The first weight stayed.

## Root cause

The service looked for the move by following `after` from record to record. A
record that never arrived ends that walk, so the service took the date the
device's own move had freed for one that something else had freed.

## Fix

When the walk ends at an id the service does not hold, `WeighIns.hasFreed` looks
at the old date itself. The weigh-in is saved when the record that counts there
is a move to the date of the new weigh-in, and a weight still stands on that
date. A removal, a move to another date or an erase is still refused as `gone`.

The old date can also have a new weight, logged after the move arrived. That one
stays. Only the device knows whether it moved the first weight or the new one, so
it sends the id in `moved`; the date is freed when that weight still stands there.
Without `moved` the new weight stays too: a weight too many shows in the list, one
that is lost does not.

A repeat is judged by what was saved before the first send, so it gets the same
answer.

A chain of records from a device can have holes anywhere, not only at its end.
Decide from what the service holds, not from a chain that has to be complete.

Enforced by: api/src/test/java/app/topend/api/nutrition/WeighInsControllerTest.java
