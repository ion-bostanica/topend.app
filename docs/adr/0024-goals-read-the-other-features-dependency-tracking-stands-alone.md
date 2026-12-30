# ADR 0024: Goals read the other features, dependency tracking stands alone

**Status:** Accepted
**Date:** 2026-12-30
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0022, who reads nutrition

## Decision

Two new modules. `goals` holds goals and habits and reads meals, weigh-ins, nights, activities and plan marks through what those modules offer; none of them knows `goals`.
`dependency` holds the private tracks and reads only the owner's time zone. Results are worked out when read, never saved. Each module is a part of its own in export and erase.

## Context

- When: 2026-12-30 — step 5 checks habits from records of three other modules, and adds the most sensitive records in the app.
- Saved records change later: a meal is corrected, Garmin replaces a night. A saved status or streak would go stale.
- `wearable` and `care` read the time zone from `nutrition`, and `wearable` hands in the recorded energy. Nothing may depend on `wearable` so far, and a test holds that.

## Before / After

```mermaid
flowchart LR
  W[wearable] --> N[nutrition]
  C[care] --> N
```

```mermaid
flowchart LR
  G["goals (new)"] --> N[nutrition]
  G --> W[wearable]
  G --> C[care]
  W --> N
  C --> N
  D["dependency (new)"] -->|time zone only| N
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Two modules, results worked out on read** (chosen) | A correction shows at once; the private records can be erased alone and no other module can read them | More reading per screen | P2 × I2 = 4: Goals opens slowly with a long history |
| | B. One module for all three | Less code | Private records share a store, a screen and an erase with goals | P2 × I3 = 6: a tracked name shows where it should not |
| | C. Two modules, results saved each night | Fast to read | Every correction needs a recount; a missed one is a wrong streak | P3 × I2 = 6: the owner sees a result that is not true |

## Consequences

- Goals, habits, ticks, added sessions, typed numbers, tracks and uses keep every version (ADR 0017) and carry the device and the time they were made.
- Export and erase get two more parts, "Goals and habits" and "Dependency tracking" (ADR 0018, ADR 0020). The export holds the private records in readable form.
- A goal or habit whose source was erased or stopped says so and counts nothing as missed.
- The rule that nothing depends on `wearable` becomes: only `goals` does. ADR 0022's line that only `wearable` depends on `nutrition` becomes: `wearable`, `care`, `goals` and `dependency` do.
- An entry that waits for a connection lies on the device, a private one with its name, in the browser's storage without encryption of its own, until it is sent or discarded, also after signing out, as unsent meals do today.
- A removed goal, habit or track stays in the database and the export until its part is erased.
- No record of either module goes to an AI provider in step 5.

## Mitigations

- `goals` reads each source once per screen, for a limited range of days, through one adapter per source.
- A test fails when `dependency` is used by another module, or when another module uses `goals`.
- A test fails when a saved collection belongs to no part of the export and erase.
- The name of a track is sent to the dependency screen only; Today gets each track's id, its place and whether it takes an amount, never its name or unit.

Where: the `goals` and `dependency` modules, `WearableModuleTest`, `Records`; ADR 0010, ADR 0017, ADR 0018, ADR 0020, ADR 0022; requirements R41, R45, R46, R142, R149, R151, R153, R155.
