---
title: Encrypted database and backups - Plan
type: feat
date: 2026-12-23
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/storms/2026-12-23-first-release-step3-care
execution: code
storm: docs/storms/2026-12-23-first-release-step3-care
design_manifest: docs/design/2026-12-23-first-release-step3/README.md
---

# Encrypted database and backups - Plan

## Goal Capsule

- **Objective:** Someone who copies TopEnd's database files or backups can read nothing in them, and losing the server does not lose the records. This holds before the first medication record is saved.
- **Means:** Percona Server for MongoDB 8.0 with file encryption, `gpg`-encrypted backups and a copy of each in Oracle storage (AD3, KTD1 to KTD6).
- **Authority:** the approved folder `docs/storms/2026-12-23-first-release-step3-care/`, then this plan, then the code.
- **Stop when:** the move cannot fall back to the old database by itself, or a step would delete the old database without the owner's yes.
- **Execution profile:** one PR. The secrets under `## Operator steps` 1 and 2 exist before it merges: without them the deploy stops and production stays as it is.
- **Next:** `docs/plans/2026-12-23-002-feat-medication-care-plan.md` merges after this plan's deploy is green.

## Product Contract

### Summary

The production database moves once into an encrypted one, by itself during the deploy, and goes back to the old one when anything differs. Backups are encrypted before they are written and are copied to storage outside the server. The app says when no copy has left the server for two days.

### Problem Frame

Only the server's disk is encrypted, with Oracle's key. A copied dump or database folder is readable, and all seven backups lie on the database's own disk.

### Requirements

**Encryption**

- R101. The production database shall encrypt its own files, and every backup shall be encrypted before it is written, with a key of TopEnd's own that is kept out of the database, the backups, the logs and the repository.
- R102. When the data moves to the encrypted database, the move shall compare the number of records in every collection, and the service shall accept no new records until they match. If they do not match, then the move shall go back to the old database by itself.
- R103. When a browser asks for TopEnd over plain http, topend.app shall redirect it to https, and topend.app shall accept TLS 1.2 or later only. (after merge)

**Backups**

- R107. The service shall copy every encrypted backup to storage outside the server, shall keep the seven newest there, and shall replace those copies too when records are deleted for good. If no copy has reached that storage for two days, then the app shall say so under "Your data". (after merge)
- R108. The old database and the readable backups shall stay, apart from the daily rotation, until the owner's saved key has opened an encrypted backup, seven days have passed and the owner has agreed to their deletion; if records are deleted for good before that, then the service shall delete both at once. (after merge)

### Scope Boundaries

- The erase of today stays as it is, apart from what it does to backups, copies and the old database. The seven days to undo come with the care plan (R105, R106, R109).
- Changing the key later is not built. The runbook says that `TOPEND_DATA_KEY` must never be changed.
- Sign-in, AI calls and the export stay as they are.
- The Placement's debt lines are all in the web app and are carried by the care plan.

### Acceptance Examples

- AE1. **Covers R102.** Given an old database with 12 meals, when the move restores only 11, then the service starts on the old database with 12 meals and the deploy ends red.
- AE2. **Covers R107.** Given the newest copy reached Oracle three days ago, when the owner opens Settings, then "Your data" says since when no copy has left the server.
- AE3. **Covers R108.** Given the old database is still kept, when the owner erases meals, then the old database folder and the readable backups are empty once the backups are replaced.

## Placement

- **Owner** — TopEnd, containers API and Web app (`docs/architecture/workspace.dsl`). A new module `care` beside `nutrition`, one package per feature (`docs/adr/0010-hexagonal-per-feature-modules.md`); FR-NUT-6 in `docs/specs/topend.md` moves to a section of its own. The encryption belongs to TopEnd's own deployment. `care` only reads the profile's time zone, which `nutrition` owns.
- **Where** — `api/src/main/java/app/topend/api/care/**`; `api/src/main/java/app/topend/api/data/**`, taken out of `nutrition` first, with the addresses `/nutrition/export` and `/nutrition/data/{part}` kept; their tests; `docs/dbml/care.dbml`; `web/js/today.js`, `web/js/care.js`, `web/js/shell.js`, `web/js/settings.js`, `web/js/pending.js`, `web/js/log.js`, `web/js/nutrition.js`, `web/css/kit.css`, `web/sw.js`; `web/tests/**`. Encryption: `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/**`; the storage for the copies is TopEnd's own bucket in Oracle Cloud.
- **Reuse** — export and erase take every `Records` bean (`NutritionDataService.java:32`): extend. Erase words (`web/js/settings.js:344,392`): extend. Author from the sign-in (`TargetsController.java:46`), zone from the profile (`Profile.java:21`), append-only store (`MongoSettingsStore.java:34`), fixed-id store safe against duplicates (`MongoMealStore.java:54`): follow. Kept captures (`web/js/pending.js:32`): extend with a kind, and keep marks out of the meal lists (`web/js/log.js:472`, `web/js/nutrition.js:223`). Sheet (`web/js/shell.js:234`) and message (`web/js/settings.js:298`): share. Opening screen (`web/js/shell.js:12`): change.
- **Debt** — `web/js/settings.js:329` — a second dialog beside the shared sheet — one sheet — TopEnd
- **Debt** — `web/js/nutrition.js:107` — a copy of the unsent list in `web/js/log.js:333` — one unsent list — TopEnd
- **Debt** — `web/js/settings.js:19`, `web/js/log.js:28`, `web/js/shell.js:29`, `web/js/onboarding.js:26` — the same escape function four times — one helper — TopEnd
- **Verdict** — `placed`

## Planning Contract

### Architecture decisions

- AD3. The database and its backups are encrypted with a key of TopEnd's own, before the first medication record is saved, and each backup is also copied off the server (`docs/adr/0019-the-database-and-its-backups-are-encrypted.md`)

### Key Technical Decisions

- KTD1. The `mongo` service runs `percona/percona-server-mongodb:8.0.40-17` as `0:0` through `deployment/topend-mongo.sh`. The script copies the key to a file only the database user can read, then calls the image's own `/entrypoint.sh mongod --enableEncryption --encryptionKeyFile <file>`. Started as root, that entrypoint gives the data folder to uid 1001 and drops to it, which a folder made by the runner account needs under rootless podman. Every service of this image sets `PERCONA_TELEMETRY_DISABLE=1`. Tried on 2026-12-23: it reads the same `MONGO_INITDB_*` variables and init scripts as `mongo:8`, stores nothing readable, and exits with code 14 on a wrong key.
- KTD2. The encrypted database lives in `/srv/topend/mongo-encrypted`. The file `/srv/topend/status/database-moved` is the one fact that says which database counts. It is written once, after the comparison, as a temporary file, `sync` and rename. Before it nothing uses the encrypted database; after it nothing goes back.
- KTD3. Three lines in `.env.prod` choose the database: `TOPEND_DB_IMAGE`, `TOPEND_DB_DIR` and `TOPEND_DB_ENCRYPTED`. They only follow the marker of KTD2 and are written after it, by rename. `mongo` mounts the status folder read-only, and `topend-mongo.sh` refuses to start the plain database once the marker exists, and the encrypted one before it, except for the move itself.
- KTD4. The move streams `mongodump` from the old database into `mongorestore` on the new one, so no readable dump reaches the disk. Both run without network. The old one starts from the image that already lies on the server, never from a new pull, because `mongo:8` moves (8.3.18 today). The new one runs from the same script and folder as production, so a fault there falls back too.
- KTD5. Backups are named `topend-<UTC time>.archive.gz.gpg`: `mongodump --gzip --archive` piped into `gpg --symmetric --cipher-algo AES256`. `gpg` refuses a changed or cut file. The image carries it.
- KTD6. `rclone` copies the encrypted archives to the Oracle bucket over its S3-compatible address, at a pinned version, with the access key from the environment. A daily run copies the new archive and then deletes all but the seven newest there. It never mirrors the local folder, so a rebuilt, empty server cannot wipe the copies. Use the settings that wrote, listed, read and deleted a file there on 2026-12-23 with `rclone/rclone:1.71`: provider `Other`, region `eu-frankfurt-1`, `force_path_style = true` and `no_check_bucket = true`. The region is no secret and stands in the script; the access key may not create buckets, which `no_check_bucket` keeps `rclone` from trying.
- KTD7. One `flock` on `/srv/topend/backup.lock` covers a whole run: dump and copy of the daily backup, the replacement after an erase, the move, the key proof and the deletion of the old data.
- KTD8. The copy script writes `/srv/topend/status/last-copy` after a copy arrived. The api mounts that folder read-only and answers from the file's time, so the app never talks to Oracle.
- KTD9. The key proof and the deletion run as a `workflow_dispatch` workflow on the server's own runner, from `main` only. It checks out into a folder of its own: the runner's main checkout is the working folder of production and holds `.env.prod`, which a checkout would delete.
- KTD10. The logs of a public repository are public. The move, the backups and the workflow write the tools' output to a file of mode 600 on the server and print only what step passed or failed: no record, no count, no key.
- KTD11. The deploy writes the key and the storage access to files of mode 600 under `/srv/topend/keys`, which the containers mount read-only. They are never an `environment:` value of the compose file, because podman-compose turns those into arguments that other accounts of the shared server can read.
- KTD12. The move runs as the `systemd --user` unit `topend-move.service`, which the deploy starts and waits for. A cancelled or timed-out job cannot stop it half-way, and its `ExecStopPost` always settles the values and starts TopEnd again, also after a kill.
- KTD13. After the move this plan's commit is never reverted; a fault is fixed forward. The old folder is renamed to `/srv/topend/mongo-readable` and a plain file takes its place at `/srv/topend/mongo`, so an old compose file cannot start on old or empty data.

### High-Level Technical Design

```mermaid
flowchart TB
  A[deploy: secrets checked, images pulled and built] --> B{database-moved exists?}
  B -->|yes| R[settle: values, old folder and old backups in place]
  B -->|no| C[lock, stop the backup units and the service]
  C --> D[empty encrypted database, dump and load as a stream]
  D --> E{same number of records in every collection?}
  E -->|yes| F[write database-moved]
  F --> R
  R --> S[start on the encrypted database]
  E -->|no, any error or a kill| G[empty the new folder, start on the old database, deploy ends red]
  S --> K[first encrypted backup and its copy]
```

### Assumptions

- The database is small, so the outage lasts a few minutes. The deploy job allows 25 and grows to 40.
- The deploy creates `mongo-encrypted`, `mongo-readable`, `backups-readable`, `status` and `keys` under `/srv/topend` before the image build, because podman refuses to mount a missing folder. "Deleted" for the old database and the readable backups means emptied, from inside a container that runs as root, since their files belong to mapped users.

## Implementation Units

### Unit Index

| U-ID | Title | Files | Depends on | Turns |
|---|---|---|---|---|
| U1 | Encrypted database and the move | `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/topend-mongo.sh`, `deployment/topend-move.sh`, `deployment/topend-move.service`, `deployment/env.prod.example`, `api/compose.yaml`, `api/src/test/java/app/topend/api/MongoContainerConfig.java`, `api/src/test/java/app/topend/api/deployment/DatabaseMoveTest.java` | none | 50–80 |
| U2 | Encrypted backups, their copies and their replacement | `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/topend-backup.sh`, `deployment/topend-copy.sh`, `deployment/topend-erase.sh`, `deployment/topend-backup.service`, `deployment/topend-backup.timer`, `deployment/topend-erase.service`, `deployment/env.prod.example`, `web/tests/privacy.spec.js`, `web/tests/backup.spec.js` | U1 | 50–80 |
| U3 | The late-copy notice | `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `web/js/settings.js`, `web/tests/settings.spec.js` | none | 25–50 |
| U4 | Key proof, deletion of the old data, and the runbook | `.github/workflows/database.yml`, `deployment/topend-prove-key.sh`, `deployment/topend-delete-old.sh`, `deployment/README.md`, `web/privacy.html`, `docs/FUNCTIONAL_SPEC.md`, `docs/architecture/workspace.dsl`, `web/tests/database-steps.spec.js` | U2, U3 | 40–70 |

U1 and U2 share `docker-compose.prod.yml`, `.github/workflows/deploy.yml` and `deployment/env.prod.example`, so U2 waits for U1.

### U1. Encrypted database and the move

- **Goal:** Production runs on the encrypted database after one deploy, or on the old one as before.
- **Turns:** 50–80.
- **Requirements:** R101, R102.
- **Dependencies:** none
- **Files:** `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/topend-mongo.sh`, `deployment/topend-move.sh`, `deployment/topend-move.service`, `deployment/env.prod.example`, `api/compose.yaml`, `api/src/test/java/app/topend/api/MongoContainerConfig.java`, `api/src/test/java/app/topend/api/deployment/DatabaseMoveTest.java`
- **Approach:**
  1. `topend-mongo.sh` starts either image, encrypted or plain, and refuses the one that KTD2's marker rules out.
  2. `deploy.yml` checks `TOPEND_DATA_KEY`, writes KTD11's files and the values that follow the marker, creates the folders, pulls every image, installs `topend-move.service` and starts it with `--wait` before the restart. It ends red when a needed move did not finish.
  3. `topend-move.sh move`: with the marker there, only settle. Otherwise take the lock, stop `topend-erase.path` and `topend-backup.timer` and wait for their services, stop `topend.service`, empty the new folder, stream, compare the number of records and of indexes per collection both ways, and write the marker.
  4. `topend-move.sh settle` can be repeated and runs on every exit. With the marker: write the new values, rename the old folder (KTD13), set `topend-*.archive.gz` aside in `backups-readable`. Without it: keep the old values and empty the new folder. Then start the backup units and `topend.service`.
  5. The root folder is a variable, so the test runs the real script against real containers in a temporary folder.
  6. The test and local databases move to the same Percona image, which production now runs.
- **Execution note:** Prove the fallback first: a test that breaks the restore and finds every record in the old database.
- **Patterns to follow:** the signal handling and password file in `deployment/topend-erase.sh`; `deployment/mongo-init.js` stays unchanged.
- **Test scenarios:**
  - A database written by `mongo:8` with several collections, an index and a photo moves; every collection has the same number of records and the `topend` user can sign in and write.
  - Covers AE1. A restore that leaves one record out ends with the old values, an untouched old folder, an empty new folder and no `database-moved`.
  - The old database cannot be started: same fallback, and the service is started again.
  - Killed with SIGKILL before the marker, then settled: TopEnd runs on the old database. Killed between the marker and the values, then settled: it runs on the encrypted one. In both cases a record written afterwards is there after the next deploy.
  - A run after an interrupted move starts over and succeeds; a second run after a finished move stops nothing.
  - `topend-mongo.sh` refuses the plain database with the marker and the encrypted one without it.
  - After the move, a start with the compose file of before fails and creates no database.
  - A new folder owned by root with mode 755 works.
  - A backup or a replacement waits while the move runs, and the move waits for one that runs.
  - A word stored in a record is found in no file of the encrypted folder, and the database does not start with another key.
  - The output holds no key, no password, no record value and no count, also when the restore reports a duplicate key.
- **Verification:** `DatabaseMoveTest` passes with real `mongo:8` and Percona containers, and every existing adapter test passes on the Percona image.

### U2. Encrypted backups, their copies and their replacement

- **Goal:** Every backup is encrypted before it is written and also lies outside the server; an erase reaches all of them.
- **Turns:** 50–80.
- **Requirements:** R101, R107, R108.
- **Dependencies:** U1
- **Files:** `docker-compose.prod.yml`, `.github/workflows/deploy.yml`, `deployment/topend-backup.sh`, `deployment/topend-copy.sh`, `deployment/topend-erase.sh`, `deployment/topend-backup.service`, `deployment/topend-backup.timer`, `deployment/topend-erase.service`, `deployment/env.prod.example`, `web/tests/privacy.spec.js`, `web/tests/backup.spec.js`
- **Approach:**
  1. `topend-backup.sh` replaces the inline script of the `backup` service (KTD5) and keeps the seven newest archives. The backup services run as `0:0`, so they can write the folder and delete the markers of the api's account. A failed dump or encryption leaves no file and fails the run: the pipe's first command counts too.
  2. A `copy-backups` service runs `topend-copy.sh` in the `rclone` image, in the modes `daily` and `replace` (KTD6), and writes `last-copy` (KTD8). `replace` deletes every other archive in the bucket after the new one arrived.
  3. `topend-erase.sh` writes the new archive encrypted, deletes every older one with either name ending and every half-written file, and always empties `backups-readable`. With `database-moved` it also empties `mongo-readable`; without it, `mongo-encrypted`. It leaves the markers; they are cleared only after the copy step in `replace` mode succeeded, and only those that were there before the dump.
  4. Each unit runs dump and copy under one hold of the lock of KTD7. The minute's wait after a failed try stays.
  5. `deploy.yml` checks the four storage secrets `TOPEND_COPY_ENDPOINT`, `TOPEND_COPY_BUCKET`, `TOPEND_COPY_ACCESS_KEY` and `TOPEND_COPY_SECRET_KEY`, writes them as KTD11 says, installs both units and the timer, and after the health check takes a first backup with its copy when none is encrypted yet.
- **Patterns to follow:** the fake `mongodump` on `PATH` in `web/tests/privacy.spec.js`; the existing cases of `topend-erase.sh` stay, with the new file name.
- **Test scenarios:**
  - A daily backup writes one `.gpg` archive that `gpg` opens with the key and refuses with another key; the dumped text is in no file in between.
  - A dump that fails half-way leaves no archive, no half-written file, and a failed run.
  - The eighth daily backup deletes the oldest archive, locally and in the bucket.
  - An empty local folder with one new archive deletes nothing in the bucket while it holds seven or fewer.
  - A failed upload deletes nothing in the bucket, leaves `last-copy` as it was and fails the run.
  - After an erase the bucket and the server hold one archive each, and the marker is gone.
  - An erase whose upload fails keeps the marker, and the next try finishes it.
  - Covers AE3. An erase after the move empties the old database folder and the readable backups; before the move it leaves the old database folder alone.
  - An erase after a failed or killed move leaves no record in the encrypted folder, the readable backups or an archive with the old name.
  - A marker owned by another account in a folder of mode 1777 is deleted.
  - A daily run that starts during a replacement waits for it.
  - Neither the key nor the access key stands in any output, argument list or `environment:` value.
- **Verification:** `web/tests/privacy.spec.js` and `web/tests/backup.spec.js` pass against the real scripts with `gpg`, a fake `mongodump` and `rclone` on a local folder.

### U3. The late-copy notice

- **Goal:** The owner sees under "Your data" when backups have stopped leaving the server.
- **Turns:** 25–50.
- **Requirements:** R107.
- **Dependencies:** none
- **Design: D5** (state `copy-late`; the rest of D5 belongs to the care plan)
- **Files:** `api/src/main/java/app/topend/api/data/**`, `api/src/test/java/app/topend/api/data/**`, `web/js/settings.js`, `web/tests/settings.spec.js`
- **Approach:** A new `data` module, shaped as ADR 0010 says, answers `GET /api/data/backup-copy` with the time of the last copy and whether it is late, from the file of KTD8 in the folder `topend.backup.status-dir`. With no folder configured, a local run, it is never late. Settings asks for it once when it opens; a failed answer shows no notice, since it says nothing about the copies. U2 sets `TOPEND_BACKUP_STATUS_DIR` in the compose file.
- **Patterns to follow:** `MarkerBackupEraser` for the configured folder; `s1-note` and the words of the `copy-late` state in `docs/design/kit/step3/page.js`.
- **Test scenarios:**
  - A copy of 47 hours ago is not late; one of 49 hours ago is, with its time.
  - Covers AE2. Settings shows the drawn notice with the day of the last copy.
  - A configured folder without the file is late, with no time, and the notice says that no copy has left the server yet.
  - No configured folder is never late, and a request without the owner's sign-in gets 401.
  - The notice is absent when the copy is on time and when the answer fails.
  - The page with the notice passes the accessibility check in dark and light at 375 and 1440 px.
- **Verification:** the `copy-late` state is compared side by side with `docs/design/kit/step3/` at 375 and 1440 px, and the tests above pass.

### U4. Key proof, deletion of the old data, and the runbook

- **Goal:** The owner's saved key is proven on a copy from outside the server, and the old data goes only after that, seven days and a yes.
- **Turns:** 40–70.
- **Requirements:** R101, R108.
- **Dependencies:** U2, U3
- **Files:** `.github/workflows/database.yml`, `deployment/topend-prove-key.sh`, `deployment/topend-delete-old.sh`, `deployment/README.md`, `web/privacy.html`, `docs/FUNCTIONAL_SPEC.md`, `docs/architecture/workspace.dsl`, `web/tests/database-steps.spec.js`
- **Approach:**
  1. `database.yml` offers `prove-key` and `delete-old` (KTD9), in the `Production` environment, and starts the images with plain `docker run`, never through production's compose file.
  2. `prove-key` fetches the newest archive from the bucket, opens it with the secret `TOPEND_DATA_KEY_CHECK`, which the owner fills from the password manager, loads it into a throwaway database without network and in memory, checks that the `topend` collections are there, and writes `/srv/topend/status/key-proven`. It is the restore drill too.
  3. `delete-old` refuses unless `database-moved` and `key-proven` exist, `key-proven` is at least seven days old, and the input repeats `delete the old database`. It then empties the two folders.
  4. `web/privacy.html` says that encrypted copies of the backups lie in the owner's Oracle storage.
  5. The runbook describes the key, the bucket with its one-bucket access key, the move, both workflows, the restore of an encrypted backup into production, that the key is never changed, that the move is never reverted (KTD13, in place of today's rollback line), and that a server restart in the seconds between the marker and the new values keeps TopEnd down, with no record lost, until the deploy is run again. The spec's NFR-1 rows and the C4 model name the encryption, the bucket and the key.
- **Files outside Placement:** `docs/FUNCTIONAL_SPEC.md` and `docs/architecture/workspace.dsl` describe the storage that this plan changes; the privacy page's "Data stays on the owner's server" is no longer true.
- **Test scenarios:**
  - The right key opens the archive and writes `key-proven`; a wrong one writes nothing and fails.
  - A cut archive fails, also with the right key.
  - `delete-old` refuses without the proof, with a proof of six days, and with another confirmation text, and then deletes nothing.
  - `delete-old` with a proof of seven days empties both folders and leaves the encrypted database and backups alone.
  - `database.yml` has no trigger other than `workflow_dispatch`, refuses a branch other than `main`, and has no checkout without a `path`.
  - No script prints a key, a record, or a number of records.
- **Verification:** `web/tests/database-steps.spec.js` passes, and `deployment/README.md` holds no command that writes or reads a readable backup, except for the ones set aside.

## Operator steps

1. Before merge: the session makes the encryption key, sets it as the secret `TOPEND_DATA_KEY` of the GitHub environment `Production` without printing it, and puts it on the clipboard; the owner saves it in the password manager. Route: `gh` CLI. The deploy that follows proves R101 and R102.
2. Before merge: the session checks that the storage is free at this size, then creates the private bucket without versions, a user limited to that bucket and its access key, and sets the four `TOPEND_COPY_*` secrets. Route: Oracle console in the browser; the owner signs in. The cost is asked first when it is not free.
3. After deploy: the session reads the deploy run: "Health check" prints `/actuator/health reports UP`, the move finished, and the first copy arrived (R107). It then checks on the server that no key shows in the process list during a backup, where the operator's access allows it. Route: `gh` CLI.
4. After deploy: the session switches on "Always Use HTTPS" and the minimum TLS version 1.2 for `topend.app`, then checks with `curl` that `http://topend.app/` redirects and TLS 1.1 is refused (R103). Route: Cloudflare in the browser; the owner signs in.
5. After deploy: the owner pastes the key from the password manager into the secret `TOPEND_DATA_KEY_CHECK`; the session runs `prove-key` and deletes that secret (R108). Route: `gh` CLI, GitHub in the browser for the paste.
6. After deploy: the session looks in the Oracle console for older copies of the server's disk and tells the owner what it finds. Route: Oracle console in the browser.
7. Seven days after step 5: the session asks the owner, and on a yes runs `delete-old` (R108). Route: `gh` CLI. It is handed on to the session that is open then.

## Risks

| Risk | Score | Answer |
|---|---|---|
| Rootless podman on the server treats file owners differently from Docker in the tests | P2×I2 = 4 | KTD1 settles the owners, U1 tests them, and the move falls back by itself. |
| Every copy of the key is lost | P1×I3 = 3 | Step 1 saves it before the move; step 5 proves it. Accepted by the owner. |
| The dump of a newer MongoDB does not load into 8.0 | P1×I2 = 2 | U1 tests it with `mongo:8` as it is now; on the server the comparison decides. |
| Oracle cannot be reached for days | P1×I2 = 2 | Local backups go on, and the notice of U3 appears after two days. |

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| API and the move | `(cd api && ./mvnw -B verify)` | U1, U3 |
| Scripts and web app | `(cd web && npx playwright test)` | U2, U3, U4 |
| Compose file | `docker compose -f docker-compose.prod.yml --env-file deployment/env.prod.example config -q` | U1, U2 |
| Production | the steps under `## Operator steps` | R101 to R103, R107, R108 |

## Definition of Done

- Every unit's test scenarios pass in CI, and each R-line is met by the unit or operator step that cites it.
- No secret and no record stands in a log, a test file or the repository.
- Functional spec updated for every behaviour this plan changes.
- `deployment/README.md` matches what the deploy, the units and the workflows do.
- Code of attempts that were given up is gone from the diff.

## Tail

One PR from `wave/first-release-step3-encryption`. It changes workflow files, so its merge asks the owner. The care plan's PR waits for this one.
