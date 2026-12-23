# ADR 0019: The database and its backups are encrypted

**Status:** Accepted
**Date:** 2026-12-23
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0009 Google sign-in, decision 4 (encryption at rest)

## Decision

The production database encrypts its own files, and every backup is encrypted before it is written, from before the first medication record on.
Both use TopEnd's own key, a deploy secret with a second copy kept by the owner; each backup is also copied to Oracle storage outside the server.
The database becomes Percona Server for MongoDB 8.0, because MongoDB's free edition cannot encrypt its files.

## Context

- When: 2026-12-23 — step 3 brings the first medication records, and ADR 0009 promised to look at their protection again now.
- Today only the server's disk is encrypted, with Oracle's key; a copied backup or database folder is readable, and it lies on the database's own disk, so losing the server loses both.
- A dump reads through the running database, so encrypting the database alone leaves the backups readable.
- The owner asked for encryption in transit and in the database, and chose to cover every record, not only the sensitive ones.

## Before / After

```mermaid
flowchart LR
  A[api] --> M[(MongoDB, readable files)]
  M --> B[backups, readable files]
  M --> D[disk, Oracle's key]
```

```mermaid
flowchart LR
  A[api] --> M[("Percona MongoDB, encrypted files (changed)")]
  M --> B["backups, encrypted (changed)"]
  K["TopEnd's own key (new)"] --> M
  K --> B
  B --> O[("Oracle storage outside the server (new)")]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. The database encrypts its files; backups are encrypted too** (chosen) | Covers every record, later steps included; the app does not change | Another MongoDB build; the data moves once | P1 × I3 = 3: the key is lost, and every record with it |
| | B. The service encrypts only medication, care and dependency records | No data move; a leaked database password shows nothing | Meals and body data stay readable; each step decides again | P1 × I3 = 3: the key is lost, and those records with it |
| | C. Both layers | Most protection for the sensitive records | Two keys and two failure cases | P2 × I2 = 4: a mix-up of keys stops the app |
| | D. The disk's encryption only | Nothing to build | A copied backup shows everything | P1 × I3 = 3: such a copy leaks |

## Consequences

- The spec's "separate, stricter key handling for clinical and dependency data" becomes one key for all records, apart from the disk's.
- The encrypted database has to start empty: the data is dumped and loaded once, with a short outage.
- The old database folder and the readable backups are deleted once the new ones are proven. That cannot be undone.
- It does not protect against someone who controls the server, where the key has to be, nor against a leaked database password.
- The copies outside the server are in the same Oracle account: they survive a lost server, not a lost account.
- Replacing the backups after a deletion has to reach the copies outside the server, and the old database and readable backups while they are kept.
- The export stays readable: it is the owner's own copy.

## Mitigations

- The move compares the number of records in every collection, and goes back to the old database by itself when they differ.
- The old database and the readable backups stay until an encrypted backup was restored and seven days have passed; the owner then confirms their deletion.
- The deploy stops when the key is missing. The database does not start with a wrong key, so nothing is written with it.
- The owner keeps the second copy of the key in a password manager, before the data moves. That saved copy has to open a backup before the old database is deleted.
- The access key for the storage reaches that one bucket only, which keeps no earlier versions. The daily backup and the replacement never run together, and a replacement counts as done only when both places are.
- The app tells the owner when no copy has left the server for two days.
- The restore drill opens an encrypted backup from the storage outside the server.

Where: `docker-compose.prod.yml`; `.github/workflows/deploy.yml`; `deployment/`; ADR 0009 decision 4; NFR-1 in `docs/FUNCTIONAL_SPEC.md`; requirement R67.
