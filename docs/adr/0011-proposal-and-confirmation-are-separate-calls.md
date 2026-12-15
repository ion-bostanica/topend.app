# ADR 0011: The AI proposal and the confirmed meal are separate calls

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

One call turns a meal photo into a proposal and stores nothing; a second call stores the meal the
person confirmed. An AI estimate never reaches the store without a person's step in between.

## Context

- When: 2026-08-20 — the functional spec's confirm loop says an AI estimate is never stored as truth.
- The person confirms, edits or rejects the estimate first.

## Before / After

```mermaid
flowchart LR
  P[Person] -->|meal photo| X[Extract call]
  X --> AI[Extraction agent]
  AI --> DB[(Consumption store)]
```

```mermaid
flowchart LR
  P[Person] -->|meal photo| X[Extract call]
  X --> AI[Extraction agent]
  X -->|proposal, stores nothing| P
  P -->|confirmed meal| C[Store call, new]
  C --> DB[(Consumption store)]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Separate proposal and confirmation calls** (chosen) | no estimate is stored as truth | the proposal itself is not kept | P3 × I1 = 3: the estimator's error per meal cannot be measured |
| | B. One call that extracts and stores the estimate | one round trip | breaks the confirm loop | P3 × I3 = 9: unconfirmed AI estimates stored as truth |

## Consequences

- No AI estimate reaches the store without a person's step in between.
- The proposal is not kept, so the estimator's error per meal cannot be measured yet.
- The store call answers 201 on success and 400 on an empty item list.

## Mitigations

- The missing measurement is listed as debt in the backfill pull request.

Where: `POST /nutrition/consumptions/extracts`, `POST /nutrition/consumptions`, `ConsumptionProposal`, `Consumption` (`source`, `confirmedBy`), `NutritionController`
