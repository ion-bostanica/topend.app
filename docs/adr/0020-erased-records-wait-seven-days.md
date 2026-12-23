# ADR 0020: Erased records wait seven days before they are deleted

**Status:** Accepted
**Date:** 2026-12-23
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0018 Export and erase are their own module

## Decision

An erase takes the records off every screen and out of the export at once, and deletes them for good after seven days.
Until then the owner can undo the erase, or delete at once.
The backups are replaced when the records are deleted for good, not when the owner erases.

## Context

- When: 2026-12-23 — the owner went through the risks of step 3 and chose this against erasing by mistake.
- Today an erase deletes at once and replaces every backup, so one wrong confirmation cannot be repaired.
- Medication history cannot be typed in again from memory.

## Before / After

```mermaid
flowchart LR
  E[Erase, confirmed twice] --> D[records deleted]
  D --> B[backups replaced]
```

```mermaid
flowchart LR
  E[Erase, confirmed twice] --> H["records set aside (new)"]
  H -->|Undo| R["records back (new)"]
  H -->|seven days, or Delete now| D[records deleted]
  D --> B[backups replaced]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Seven days to undo** (chosen) | A mistake can be repaired for a week | The records stay on the server and in the backups for that week | P1 × I2 = 2: someone reads records the owner thinks are gone |
| | B. Delete at once, after typing a word | Gone at once; little to build | A mistake is final | P1 × I3 = 3: the wrong part is erased |
| | C. Delete at once, after two questions | Nothing to build | Two quick taps are enough | P2 × I3 = 6: the wrong part is erased |

## Consequences

- The records move to collections of their own, so no list, total or export has to filter them out.
- The rule covers every part: meals, targets, medication and care, and everything. The live erase of meals and targets changes with it.
- Undo brings every record back as it was and keeps what was added since. Where only one value can count, the newest does.
- The app says that erased records stay on the server and in the backups until the time it names. The export leaves them out.
- Each erase holds what was live at that moment and is undone alone, also when "Everything" follows a part.
- Marks a device has not sent yet are deleted at once and do not come back.

## Mitigations

- "Delete now" ends the wait after one more question. An undo asks first when something was added since.
- Each erase is one record with its part, its instant, its deadline and its state, saved before anything moves. Only records saved before that instant move, a stopped move goes on by itself in the recorded direction, and nothing is deleted while an undo runs.
- A deletion that falls due while the service is down runs at its next start.
- A restore drops the whole database first and gives every waiting erase a new seven days. The runbook has the owner repeat erases made since that backup.

Where: the data module; ADR 0018; requirements R9, R66, R95, R105, R106; SPEC-02 R9 and SPEC-21 in `docs/specs/topend.md`.
