# ADR 0025: Planning is its own module and never reads medication, care or dependency tracking

**Status:** Accepted
**Date:** 2026-12-31
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0024, who may read goals and what goes to an AI provider

## Decision

A new module `planning` holds plan rules, plan requests and plans. It reads goals, nutrition and sleep and training, and sends the AI provider what the owner allowed. It has no access to `care` or `dependency`: the app itself puts medication and routines beside the sessions.

## Context

- When: 2026-12-31 — step 6 lets an AI write plans from the owner's records. The owner decided that medication, care and dependency tracking are never sent.
- ADR 0024 says no module uses `goals`, only `goals` uses `wearable`, and no record of goals goes to an AI provider. Tests hold all three.
- A goal or habit can count the days a medication was taken, and its result then carries that medication's name.
- A day plan must differ in no medication or supplement from the saved plans (R75).

## Before / After

```mermaid
flowchart LR
  G[goals] --> N[nutrition]
  G --> W[wearable]
  G --> C[care]
  N -->|meals only| AI[AI provider]
```

```mermaid
flowchart LR
  P["planning (new)"] --> G[goals]
  P --> N[nutrition]
  P --> W[wearable]
  P -->|"no care, no dependency (new)"| AI[AI provider]
  G --> C[care]
  N -->|meals only| AI
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. A module without access to care; the app joins the day's care items when it shows the plan** (chosen) | A medicine cannot be sent or changed, whatever the AI answers; a changed dose shows at once | The AI cannot plan around a medicine | P1 × I3 = 3: a goal's own name, typed by the owner, names a medicine |
| | B. Planning reads care and sends it | Sessions fit around medicines | Health data of the most private kind leaves the server; every answer must be compared with the saved plans | P2 × I3 = 6: an answer changes a dose and the check misses it |
| | C. Planning inside `goals` | No new module | The module that reads `care` would also talk to the AI provider | P2 × I3 = 6: a medication's name reaches the provider |

## Consequences

- The rule that no module uses `goals` becomes: only `planning` does. The rule that only `goals` uses `wearable` becomes: `goals` and `planning` do.
- ADR 0024's line that no record goes to an AI provider becomes: goals and habits go there for a plan the owner asks for, except those measured by a medication, supplement or routine; nothing of `dependency` ever does.
- Settings and the privacy page name what is sent, in the same release.
- Rules, requests and plans keep every version (ADR 0017), are in the export and the encrypted backups, and are erased as one part, "Plans and rules" (ADR 0018, ADR 0020).
- A plan holds the id of a goal or habit, never its name. The reasons the AI wrote may still name it after it was erased, until plans are erased too.
- A day plan stores sessions only, so R75 holds by construction.

## Mitigations

- A test fails when `planning` depends on `care` or `dependency`, or when another module than `planning` uses `goals`.
- A test sends a full set of invented records and fails when the request holds a medication, a routine, a mark, a track or a goal measured by one.
- The screen that asks for a plan names what is sent; each plan lists what it was built from.
- A test fails when a saved collection belongs to no part of the export and erase.

Where: the `planning` module, `GoalsModuleTest`, `WearableModuleTest`, `CareModuleTest`, `DependencyModuleTest`, `Records`; ADR 0010, ADR 0017, ADR 0018, ADR 0020, ADR 0024; requirements R75, R163, R164, R165, R179, R185, R186.
