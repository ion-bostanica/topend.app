# 11. The AI proposal and the confirmed meal are separate calls

Status: Accepted
Date: 2026-08-20

Why: The functional spec's confirm loop says an AI estimate is never stored as truth: the person
confirms, edits or rejects it first.

Decision: `POST /nutrition/consumptions/extracts` (multipart photo) returns a
`ConsumptionProposal` and stores nothing. `POST /nutrition/consumptions` (JSON) stores a
`Consumption` the client sends back after confirmation, with `source` and `confirmedBy`, and
answers 201; an empty item list answers 400 (`NutritionController`).

## Consequences

- No AI estimate reaches the store without a person's step in between.
- The proposal itself is not kept, so the estimator's error per meal cannot be measured yet
  (listed as debt in the backfill pull request).
