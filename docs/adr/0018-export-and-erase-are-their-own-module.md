# ADR 0018: Export and erase are their own module

**Status:** Accepted
**Date:** 2026-12-23
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0010 Hexagonal modules per feature

## Decision

Export, erase and the replacement of the backups move out of the nutrition module into a module of their own.
Each feature module hands it its own records, so a new feature is exported and erased without a change to another feature.

## Context

- When: 2026-12-23 — step 3 adds the second feature that saves records; five more steps follow.
- Export and erase stand inside the nutrition module today, and the care module would have to depend on it.
- Every step has to export and erase its own records from the first one it saves.

## Before / After

```mermaid
flowchart LR
  S[Settings screen] --> N[nutrition module]
  N --> E[export and erase]
  E --> B[backup replacement]
  N --> DB[(MongoDB)]
```

```mermaid
flowchart LR
  S[Settings screen] --> D["data module (new)"]
  D --> B[backup replacement]
  N[nutrition module] -->|its records| D
  C["care module (new)"] -->|its records| D
  N --> DB[(MongoDB)]
  C --> DB
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. A module of its own that every feature hands its records to** (chosen) | Features stay apart; the next five steps add records without touching it | Working code moves | P1 × I3 = 3: the move breaks the live export or erase |
| | B. The care module uses the nutrition module's export and erase | Nothing moves | Every later feature depends on nutrition | P3 × I2 = 6: the modules grow into one |
| | C. Each feature has its own export and erase | No shared code | Several files to download, several erasures, several backup runs | P2 × I3 = 6: a part is forgotten and stays after an erase |

## Consequences

- The addresses of export and erase stay as they are, so an open or installed app keeps working through the deploy.
- Erase gets a fourth part, "Medication and care".
- The care module still reads one value of nutrition, the profile's time zone.
- An erase waits seven days before it deletes (ADR 0020).
- Moving the code comes first; the care records join after it.

## Mitigations

- The existing export and erase tests move along unchanged and stay green before anything is added or the seven days come in.
- A test fails when a saved collection belongs to no part of the export and erase.

Where: ADR 0010; `NutritionDataService`, `NutritionDataUseCase`, `BackupEraser`, `NutritionDataController`; requirements R8, R9, R68, R95.
