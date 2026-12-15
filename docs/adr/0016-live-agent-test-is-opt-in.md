# ADR 0016: The live agent test runs only when an FDC key is set

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

The end-to-end test of the real extraction agent runs only when a FoodData Central key is set; every
other test mocks the port or the HTTP server, so the default build needs no keys and spends nothing.

## Context

- When: 2026-08-20 — the agent can only be checked end to end against a real vision model and the real FoodData Central API.
- Those cost money and need keys a contributor may not have.
- The live test runs the agent on two fixture photos, on the provider the config switch picks.

## Before / After

No structural change: a rule for when one test runs.

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Live test opt-in on the key** (chosen) | default build needs no keys and spends nothing | the real agent is checked only when someone runs it with keys | P2 × I2 = 4: a regression in the real agent goes unseen |
| | B. Live test in every build | the real agent checked on every build | every build needs keys and costs money | P3 × I2 = 6: contributors without keys cannot build |

## Consequences

- The default build needs no keys and spends nothing.
- A regression in the real agent shows only when someone runs the test with keys.

## Mitigations

- Every other test mocks the port or the HTTP server, so the code paths around the agent stay covered.

Where: `ExtractionAgentIT`, `photos/apple.jpg`, `photos/meal.jpg`, `FDC_API_KEY`, `@EnabledIfEnvironmentVariable`, `SPRING_AI_DEFAULT`, `FdcClientTest`, `MockRestServiceServer`
