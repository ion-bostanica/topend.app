# ADR 0022: A wearable module records training, nutrition decides what counts

**Status:** Proposed
**Date:** 2026-12-28
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

Nights and activities belong to a module of their own, `wearable`. It hands the nutrition module one figure, the energy recorded on a day.
Nutrition decides: until the day is over and synced, the higher of plan and recording counts; then the recording, or the plan if nothing was recorded.

## Context

- When: 2026-12-28 — step 4 adds the first recorded activities; the daily target uses the planned training energy so far.
- The plan had a recording replace the planned energy at once, so a short walk in the morning would cut the target of a hard day.
- Garmin's calories are expected to contain the resting part (not checked yet), and TopEnd's target already counts resting energy for the whole day.

## Before / After

```mermaid
flowchart LR
  P[planned energy of the day type] --> T[daily target]
```

```mermaid
flowchart LR
  G[Garmin] --> W["wearable module (new)"]
  W -->|energy recorded on the day| R["rule: plan or recording (new)"]
  P[planned energy of the day type] --> R
  R --> T[daily target]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. The higher today, the recording afterwards, the plan if nothing was recorded** (chosen) | The target never drops during the day; finished days follow what was done | A skipped workout shows only once the day is over | P1 × I2 = 2: a forgotten watch leaves the plan standing |
| | B. The recording replaces the plan at once | One simple rule | A walk cuts the target of a hard day | P3 × I2 = 6: the owner eats too little before training |
| | C. As A, and a finished day without a recording counts zero | A skipped workout is always seen | A forgotten watch cuts the target | P2 × I2 = 4: a trained day looks like rest |
| | D. The watch's active energy of the whole day | Every step counts | Daily living is counted twice | P3 × I2 = 6: the target is too high |

## Consequences

- Only `wearable` depends on `nutrition`: it reads the time zone and hands in the recorded energy. Nutrition knows no Garmin.
- Past targets change where the watch recorded training, because targets are worked out on read.
- One record per day and one per activity is kept and replaced, with its source and the time it was fetched. Earlier values are not kept.
- An activity counts without its resting part once a real one has shown that Garmin's figure contains it, and a session of several sports counts once.
- Erase gets a fifth part, "Sleep and training". Erasing it stops the sync, and past targets return to the plan. The data module gets a step each feature is told of before the first record is set aside: `wearable` saves there that the sync is stopped and, for everything, deletes the key.

## Mitigations

- Nutrition and the new screen name the energy that counts and where it comes from.
- A day counts as over only when it was fetched after it ended with every kind of data, and Garmin then held watch data for a later day.
- One real activity is compared with Garmin Connect before the resting part is taken off.
- A test fails when a saved collection belongs to no part of the export and erase. The key's collection is the one named exception to the export.

Where: the `wearable` module, `ActivityEnergyPort`, `TargetsService`; ADR 0010, ADR 0018, ADR 0020; requirements R38, R87, R117 to R122, R127.
