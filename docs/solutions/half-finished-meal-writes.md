# Postmortem: half-finished and doubled meal writes

## Symptom

Two confirms at the same moment stored two meals. After one failed write, every later change or
delete of that meal failed. In the app both showed as "can't reach its server".

## Root cause

Each write touches two records, and production runs a single MongoDB node, which has no
transactions. The confirm read the proposal's status, stored a meal under a random id and marked
the proposal afterwards, so nothing in the store tied one proposal to one meal. A change inserted
the version first and the meal second; when the second write failed, the version id stayed taken.

## Fix

One record decides, and the other follows from it.

- A meal takes its proposal's id, so the store refuses a second one. The proposal is marked
  after the meal is stored; a retry finds the meal, marks the proposal and answers 409.
- `meals` is written first, on the condition that the version before is still the latest. The
  history gets only stored versions, and each write puts back the version before it. A deleted
  meal has no next write, so deleting it again puts its last version back and answers 204.
- The app tells 409 and 404 apart from no connection.

## Lesson

Without transactions, order the writes so that the first decides and the rest can be repeated.
Test every write failing once, of every kind of write: the delete was missed at first.

Enforced by: api/src/test/java/app/topend/api/nutrition/adapter/out/mongo/MongoMealStoreWritesTest.java
