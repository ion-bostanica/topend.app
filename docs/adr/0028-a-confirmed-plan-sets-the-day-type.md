# ADR 0028: A confirmed plan sets the day type for the food targets

**Status:** Accepted
**Date:** 2026-12-31
**Deciders:** Owner
**Supersedes:** none
**Amends:** ADR 0022, where the planned training energy of a day comes from

## Decision

Nutrition asks for the planned day type of a date before it uses the fixed week in Settings. A confirmed plan answers with Hard, Easy or Rest for its days. Changing or removing a plan never touches a day that is over.

## Context

- When: 2026-12-31 — step 6 plans training that can differ from the fixed week in Settings.
- The day type gives the planned training energy, and with it the day's food target.
- ADR 0022 settled how planned and recorded energy count together; that stays.
- Targets are worked out on read and never stored, so a changed plan could change the past.

## Before / After

```mermaid
flowchart LR
  S[fixed week in Settings] --> P[planned energy]
  P --> R[rule: plan or recording]
  R --> T[daily target]
```

```mermaid
flowchart LR
  C["confirmed plan (new)"] -->|first| P[planned energy]
  S[fixed week in Settings] -->|days without a plan| P
  P --> R[rule: plan or recording]
  R --> T[daily target]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Nutrition asks through an outlet that planning fills, by date** (chosen) | Food follows the planned training; nutrition knows no plans | Targets have two sources | P2 × I2 = 4: the owner does not see why a target moved |
| | B. Confirming a plan rewrites the week in Settings | One source | The fixed week is lost, and past weeks change with it | P3 × I2 = 6: old targets change without a word |
| | C. Plans and targets stay apart | No change | The app plans a hard day and feeds a rest day | P3 × I2 = 6: too little food before training |

## Consequences

- A hard session makes a Hard day, only easy ones an Easy day, none a Rest day. The energy of each type stays the one in Settings.
- Nutrition says "from your plan" beside the day type.
- Each date has one confirmed plan, set by the last confirm, change or removal; a day that is over keeps it.
- A new plan keeps today's sessions that start before it was asked for, so an evening request does not turn a trained day into a rest day.
- Erasing plans returns every day to Settings, past ones too, and undoing it brings them back. The erase text says so.

## Mitigations

- A test changes, replaces and removes a plan and checks that the targets of earlier days stay.
- A confirm on the day itself says that today's food target changes.

Where: `TargetsService`, a new outlet beside `ActivityEnergyPort`; ADR 0022, ADR 0025; requirements R181, AE22, AE23.
