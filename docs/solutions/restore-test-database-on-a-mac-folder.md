# Postmortem: RestoreTest's database refused an operation on a Mac folder

## Symptom

On 2026-12-29 the full api build on a Mac failed with one of 640 tests red:
`RestoreTest.aMarkerReplacesNoBackupUntilTheLoadIsComplete`, in the setup that empties the database,
with `MongoServerError: 1: Operation not permitted`. Ten other tests of the class passed on the same
database, before and after it. The change under test touched neither the restore nor the test.

## Root cause

Inferred from the message and the setup, not reproduced: `1: Operation not permitted` is the
operating system's EPERM, passed on by the database's storage engine. The test kept the database's
files in a temporary folder of the Mac, mounted into the container. The setup drops and creates
collections, so files are deleted and made in quick succession, and that shared folder refused one
operation. On the server the folder lies on the Linux host itself.

## Fix

`RestoreTest` keeps the database in a Docker volume, inside Docker's own Linux file system, and
removes the volume before and after the class. The archives, keys, markers and status files stay in
the temporary folder, because the restore script works on those. `DatabaseMoveTest` keeps its
database in folders: the move renames them. It can still meet the same refusal on a Mac.

## Lesson

A test on a Mac keeps a database's files in a volume, unless the folder itself is what it tests.

Enforced by: api/src/test/java/app/topend/api/deployment/RestoreTest.java
