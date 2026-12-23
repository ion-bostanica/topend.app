# ADR 0017: Plans and marks keep every version

**Status:** Accepted
**Date:** 2026-12-23
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

A plan is a list of versions, each valid from a day; a change adds a version and none is overwritten.
Every mark is saved as a record of its own; the one made last counts, also when an older one arrives later.
A mark keeps the name, dose and part of the day it was made for, so a later change to the plan never rewrites it.

## Context

- When: 2026-12-23 — step 3 saves plans that change and marks that can be made without a connection.
- A dose can change in the middle of a course, or on a day that is already partly marked.
- A mark can be changed or cleared, for any day since the plan started, and sent hours after it was made.
- The spec's rule for history: a correction creates a new version, and nothing is silently overwritten.

## Before / After

```mermaid
flowchart LR
  W[Web app] --> N[nutrition module]
  N --> DB[(MongoDB)]
```

```mermaid
flowchart LR
  W[Web app] --> C["care module (new)"]
  C -->|adds a version| V["plan versions (new)"]
  C -->|adds a record| K["marks and uses (new)"]
  V --> DB[(MongoDB)]
  K --> DB
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Dated plan versions; every mark kept, with what it was made for** (chosen) | Past days stay true; corrections stay readable; a repeated send is harmless | Reading a day picks the last record per item | P1 × I2 = 2: a picking fault shows an earlier mark |
| | B. Dated plan versions; one record per mark, replaced | Fewest reads | The earlier state of a mark is lost, against the rule for history | P2 × I2 = 4: a wrong correction cannot be traced |
| | C. One plan record, overwritten; the dose copied into each mark | Fewest records | An unmarked past day shows the new dose; no plan history | P3 × I2 = 6: earlier days change when a plan changes |

## Consequences

- A version holds every field of the form: name, kind, purpose, note, dose and its steps, schedule and last day. A past day shows the name it had then.
- The version valid on a day is the last one saved among those that start on or before it, without the ones a later change replaced: every version from the change's day on, and a change that had not started.
- A version says from which day "every so many days" is counted, so a change of dose does not move the days.
- A cleared mark and a removed use are records too, so an older one sent late cannot come back.
- A routine's mark holds the state of each step by the step's own id. A logged use keeps its unit.

## Mitigations

- The device sends how long ago a mark was made, not its clock time, so a wrong clock does not decide which mark counts.
- Each record carries an id made on the device; a repeated send saves nothing new.
- The service refuses a mark for a day ahead and for an item not due on that day, and the app shows the refused mark with Discard.
- Tests cover the repeated send, the late older mark, the day before a dose change, and a dose changed after it was marked.

Where: requirements R31, R34, R78, R91, R94 in `docs/plans/2026-12-13-001-feat-first-release-plan.md`; `MongoSettingsStore`, `MongoMealStore` (patterns reused); `docs/dbml/care.dbml`.
