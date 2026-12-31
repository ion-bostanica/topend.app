# Postmortem: a change of an erased weigh-in was saved as a new one

## Symptom

A device changed a weigh-in that had been erased meanwhile, and the service
saved it. A weigh-in made before its date was removed, but sent later, brought
the date back. A move that got no answer left the old date standing when another
weight followed it.

## Root cause

An entry can name a record in `after` that the service does not hold, for two
reasons: the record was erased, or it never arrived. The service could not tell
them apart and accepted both. The app dropped `movedFrom` once a move had been
sent, as if sent meant arrived.

## Fix

The device says which it is: `unanswered` is true when `after` names a record of
its own without an answer. Without it an unknown `after` is refused as `gone`,
and so is an entry without `after` made before its date was freed. The app
repeats `movedFrom` until there is an answer, and the service ignores it when the
date is free already.

A send without an answer is a third state beside saved and not saved. Pass it
on; do not let the receiver guess.

Enforced by: api/src/test/java/app/topend/api/nutrition/WeighInsControllerTest.java
