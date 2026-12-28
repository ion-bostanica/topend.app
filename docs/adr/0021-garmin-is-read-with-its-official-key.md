# ADR 0021: Garmin is read with its official key, kept in the database

**Status:** Proposed
**Date:** 2026-12-28
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

TopEnd reads sleep, recovery and activities through Garmin's official personal API, with a key the owner makes in Garmin Connect.
The owner types the key into Settings; TopEnd keeps it in the encrypted database and never shows it again.

## Context

- When: 2026-12-28 — step 4 needs a source, and Garmin has offered a key for one's own data since October 2026.
- The plan expected a sign-in with the account's password through an unofficial client.
- The key ends after a year at the latest. Garmin gives a token for at most a day in exchange for it.
- The official API has no Training Readiness and no minute-by-minute night.

## Before / After

```mermaid
flowchart LR
  P[Garmin account password] --> U[unofficial client on the server]
  U --> G[Garmin's private addresses]
```

```mermaid
flowchart LR
  K["key made in Garmin Connect (new)"] --> S["Settings (new block)"]
  S --> D[(encrypted database)]
  D --> W["wearable module (new)"]
  W --> G["Garmin personal API (new)"]
```

## Options

The source:

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. The official key only** (chosen) | Supported by Garmin; no password on the server; the key can be removed in Garmin at any time | No Training Readiness; a new key every year | P1 × I2 = 2: Garmin changes or ends the offer |
| | B. The official key and an own readiness score | One number for the day | A score nobody has checked | P2 × I2 = 4: training follows a wrong number |
| | C. The official key and the unofficial sign-in for readiness | Garmin's own readiness | The password on the server for one value | P3 × I2 = 6: the sign-in breaks or the account is locked |
| | D. The unofficial sign-in only | Every value | Not supported; the password on the server | P3 × I3 = 9: Garmin blocks it and the sync ends |

Where the key is kept:

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| | A. A deploy secret in a protected file | Outside the database and the backups | A new key needs a deploy | P1 × I2 = 2: a new key is forgotten and the sync stops |
| ✅ | **B. Typed into Settings, in the encrypted database** (chosen) | The owner replaces it alone, in a minute | It is in the encrypted backups too | P1 × I3 = 3: someone with the database and its key reads the owner's Garmin data |
| | C. A file put on the server by hand | Nothing to build | Work on the server every year | P2 × I2 = 4: a mistake on the server stops the sync |

## Consequences

- The key leaves the browser once, when it is saved. No answer, log or export of TopEnd holds it.
- Heart rate variability, Body Battery, sleep score and resting heart rate stand where the plan had readiness measures.
- The day's token stays in memory; a restart asks for a new one.
- The compose file and the deploy need no new secret.

## Mitigations

- A key is saved only after Garmin has accepted it.
- TopEnd names the key's last day on screen from fourteen days before it.
- Remove the key deletes it at once, and so does erasing everything. Settings tells the owner to remove it in Garmin too, which makes copies in backups useless.
- Garmin sits behind one out-adapter, so another source replaces one class.
- The connection ships first. The owner's real key then shows what Garmin answers before the screens and the target depend on it.
- After a restored backup the sync stays stopped until the owner starts it, because the backup can hold a removed key.

Where: the `wearable` module; ADR 0010, ADR 0019; requirements R12, R36, R37, R110, R111, R112, R128.
