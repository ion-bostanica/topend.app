# ADR 0011: The AI proposal and the confirmed meal are separate calls

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none
**Amended:** 2026-12-22, proposals are stored (first-release decision 24)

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

## Amendment, 2026-12-22 (first-release decision 24)

The two calls stay separate, but the proposal is now stored too: still never as a meal.

- `POST /nutrition/proposals` (a multipart `photo`, or JSON `{text}`) stores the AI output as a
  proposal with status `unconfirmed`, its source (`photo` or `typed`), provider, model, time taken
  in ms and tokens, and answers 201. A photo is kept as a reduced JPEG, long edge at most 1,280 px,
  never the original. No food found is a proposal with no items; past 60 s the call answers 504 and
  stores nothing.
- `POST /nutrition/meals {proposalId, eatenAt, items}` stores the meal the owner confirmed, linked
  to its proposal, and marks the proposal `confirmed`; `POST /nutrition/proposals/{id}/reject` marks
  it `rejected` and keeps it. A proposal confirmed or rejected once answers 409 on a second try.
- A meal is versioned: `PUT` and `DELETE /nutrition/meals/{id}` append a version and keep every
  earlier one; a deleted meal leaves day totals and the AI-error averages and stays stored.
- The AI error of a meal is its proposal minus its latest version (negative: the AI was under).
- The author of every record is the signed-in owner, never a field of the request body.

```mermaid
flowchart LR
  P[Person] -->|photo or words| X[Proposal call]
  X --> AI[Extraction agent]
  X --> PS[(proposals, photos)]
  X -->|proposal| P
  P -->|confirmed or corrected items| C[Meal call]
  C --> MS[(meals, meal_versions)]
  C -->|confirmed| PS
```

The cost the first version accepted (the proposal is not kept, so the estimator's error cannot be
measured) is gone. The new cost: proposals and photos take space and are personal data, so export
and erasure cover them (first-release decisions 24 and 32).

Where: `POST /nutrition/proposals`, `POST /nutrition/proposals/{id}/reject`, `GET /nutrition/photos/{id}`, `POST|PUT|DELETE /nutrition/meals`, `GET /nutrition/days`, `GET /nutrition/ai-error`, `MealProposal`, `Meal`, `MealVersion`, `AiError`, `ConsumptionService`, `NutritionController`, `docs/dbml/nutrition.dbml`
