# ADR 0023: Weigh-ins are saved one per date and belong to nutrition

**Status:** Accepted
**Date:** 2026-12-30
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

A logged body weight is a weigh-in, saved by the nutrition module, one per date. The targets of a day use the latest one dated on or before that day, else the earliest one, as today.
Goals read the weigh-ins through nutrition. Erasing the targets erases them; erasing goals does not.

## Context

- When: 2026-12-30 — step 5 lets the owner log a weight under Goals, and from then on it replaces the typed one (R80).
- Until now the weight is a field of the profile, with its date. Every daily target is worked out from it.
- Two features need the same number: the food targets and a weight goal. One of them has to own it.

## Before / After

```mermaid
flowchart LR
  P[weight in the profile] --> T[daily targets]
```

```mermaid
flowchart LR
  P[first weight, typed at set-up] --> W["weigh-ins, one per date (new)"]
  L["Log weight (new)"] --> W
  W --> T[daily targets]
  W --> G["weight goal (new)"]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Nutrition owns the weigh-ins, goals read them** (chosen) | Targets work without goals; erasing goals cannot break them | The Goals screen writes through nutrition | P1 × I2 = 2: a reader looks for the weight in the wrong module |
| | B. The goals module owns them, nutrition reads them | All of the screen's data in one place | Erasing goals would leave the food targets without a weight | P2 × I3 = 6: targets stop after an erase |
| | C. As A, but targets use the 14-day average | One heavy day does not move the target | A new weigh-in seems to do nothing; the shown weight is one nobody measured | P2 × I2 = 4: the owner distrusts the target |

## Consequences

- The weights already saved with the profile count as weigh-ins of their dates. They are read, not copied, so no saved record is rewritten.
- A second weigh-in for a date replaces the first on the screens; the earlier version stays saved (ADR 0017).
- A weigh-in for a past date changes the food targets of the days after it, up to the next one, as a typed weight does today. New: the app says so when it is saved.
- The only weigh-in cannot be removed, because the targets need one.
- Settings shows the weight and its date and no longer has fields for it.

## Mitigations

- Every day's targets show the weight they rest on and its date.
- A test compares the targets of saved days before and after the change: with the same weights they are the same.
- The weigh-ins are read once for a range of days, not once per day.

Where: `nutrition`, `BodyWeightPort`, `TargetsService`; ADR 0010, ADR 0017, ADR 0018; requirements R43, R80, R129, R130, R151.
