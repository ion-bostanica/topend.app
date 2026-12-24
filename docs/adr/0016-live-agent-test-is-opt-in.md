# ADR 0016: The live agent test runs only when an FDC key is set

**Status:** Accepted · amended 2026-12-24 by Amendments 1 and 2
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

## Amendment 1 — 2026-12-24: the live agent test also runs once a week in GitHub

**Status:** Accepted · **Deciders:** the operator

### Decision

The live agent test also runs once a week in GitHub, with an AI key of its own that has a monthly spending limit.
Reason: today a fault in the real agent shows only when someone runs the test by hand.

### Context

- When: 2026-12-24 — three quality checks (foods found, seconds, tokens) read "cannot be measured", because no run has the keys.
- The repository is public, so a key must never be readable by a pull request from outside.
- One run takes two photos and is estimated at 3 to 5 US cents. The release plan (decision 37) measured 3,370 tokens for a one-food
  photo and 8,755 to 17,012 for a full plate, at about 1.2 US cents a meal. The quality page's "150,000 to 250,000" is out of date.

### Before / After

No structural change: a rule for when one test runs.

Before, Decision: "The end-to-end test of the real extraction agent runs only when a FoodData Central key is set; every other test mocks the port or the HTTP server, so the default build needs no keys and spends nothing."

After, Decision: "The end-to-end test of the real extraction agent runs only when a FoodData Central key is set: by hand, and once a week in GitHub on the default branch, with an AI key of its own that has a monthly spending limit. Every other test mocks the port or the HTTP server, so the default build needs no keys and spends nothing."

### Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Weekly, own key with a limit** (chosen) | three checks get real numbers for about 20 US cents a month | two keys to keep in GitHub | P1 × I2 = 2: a leaked key can spend at most the limit |
| | B. By hand only, as today | no key in GitHub | the three checks stay without a result | P2 × I2 = 4: a fault in the real agent goes unseen |
| | C. In every build | found at once | cost on every build; outside contributors cannot build | P3 × I2 = 6: builds fail without keys |

### Consequences

- The food search, the seconds and the tokens are recorded once a week on the quality page.
- The default build stays free of keys and cost.
- The token check can be red in some weeks, because a full plate can go over 15,000.
- The quality page gets the measured numbers in place of the old ones.

### Mitigations

- The keys sit in a GitHub environment that only the default branch can use, and the AI key has a monthly limit of 5 US dollars.
- A run without a key or without an answer from the service reads "not measured", never passed.

Where: `ExtractionAgentIT`, `.github/workflows/quality.yml`, `docs/quality-attributes.md` FF-C2, FF-R1, FF-E1.

## Amendment 2 — 2026-12-24: the weekly run uses the app's own keys

**Status:** Accepted · **Deciders:** the operator

### Decision

The weekly run uses the two keys the live app uses, from the GitHub environment `Production`, and gets no keys of its own.
Reason: working keys exist, and the run costs about 20 US cents a month.

### Context

- When: 2026-12-24 — Amendment 1 asked for a separate AI key with a monthly limit; nobody has made one.
- GitHub cannot copy a stored secret, so the job has to read it from the environment that holds it.

### Before / After

No structural change: a rule for which keys one job reads.

Before, Decision: "… once a week in GitHub on the default branch, with an AI key of its own that has a monthly spending limit."

After, Decision: "… once a week in GitHub on the default branch, with the keys of the live app."

### Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. The app's own keys** (chosen) | nothing to make or renew | the test and the app share one budget | P1 × I3 = 3: a fault in the test uses up the app's budget |
| | B. Keys of its own with a limit | the test can spend at most the limit | two more keys to make and keep | P1 × I2 = 2: a leaked key can spend at most the limit |
| | C. No weekly run | no cost | three checks stay without a result | P3 × I2 = 6: a fault in the real agent goes unseen |

### Consequences

- The three checks get a result without a new key.
- A changed key in `Production` reaches the test too.
- GitHub lists each weekly run among the deployments of `Production`, though it deploys nothing.

### Mitigations

- The job runs on the default branch only, on its schedule or by hand, never for a pull request. It takes two photos and ends after 20 minutes at most.

Where: `.github/workflows/quality.yml` job `live-agent`, `docs/quality-attributes.md`.
