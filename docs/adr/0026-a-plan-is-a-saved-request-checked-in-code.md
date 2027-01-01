# ADR 0026: A plan is written as a saved request, and code checks the rules

**Status:** Accepted
**Date:** 2026-12-31
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

Asking for a plan saves a request and answers at once; the service writes the plan on its own and the app asks for the state every few seconds. Code checks every answer against the owner's hard rules, sends a broken one back with the rule named, at most three times, and never shows it.

## Context

- When: 2026-12-31 — a plan can need four AI answers of up to a minute each, and the owner may leave the screen.
- Production stands behind a tunnel that ends a long request before that.
- A meal is answered inside one request today (ADR 0011, ADR 0014).
- The AI may say a plan keeps a rule when it does not.

## Before / After

```mermaid
flowchart LR
  A[App] -->|waits for the answer| M[meal request]
  M --> AI[AI provider]
```

```mermaid
flowchart LR
  A[App] -->|asks for the state| R["saved request (new)"]
  R --> J["writer in the service (new)"]
  J --> AI[AI provider]
  J --> K["rule check in code (new)"]
  K -->|"broken, up to 3 times"| J
  K --> P["proposal (new)"]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Saved request, written in the service, checked in code** (chosen) | Survives a closed app; a rule is certain; every device sees the state | A restart ends a running request | P2 × I1 = 2: a deploy during writing means asking again |
| | B. One long request, as for meals | Least code | The tunnel ends it; closing the app loses the plan | P3 × I2 = 6: plans that needed a rewrite never arrive |
| | C. A queue that goes on after a restart | Nothing is lost | More parts for one owner and a few requests a week | P1 × I2 = 2: a request that fails starts again and again and costs money |
| | D. The AI checks its own plan | No rule code | Not certain | P2 × I3 = 6: two hard days in a row are shown |

## Consequences

- One request of each kind runs at a time. A second one leads to the running one, also when two devices ask at once.
- An answer that is not a complete plan counts as broken and uses up one of the rewrites.
- An AI provider that fails or is too slow ends the request; that is no rewrite and is not tried again by itself.
- A request that was running when the service stopped says so at the next look. An erase of plans or of everything ends it, and a late answer is dropped.
- A rule is checked over the plan and the confirmed days around it; only a break the new sessions cause or make worse counts.
- A plan can cost up to four AI answers. Each request keeps its model, time, tokens and number of answers.
- A proposal, its edits and the confirmed plan are versions of one plan, with the rules as they were when checked.

## Mitigations

- Each answer may take 60 seconds and a request five minutes in all.
- Every rule type is tested with examples that keep and break it, week borders, clock changes and midnight included.
- A confirm names the version it answers and is refused when a newer one exists.
- The log holds numbers and the type of a failed rule only.

Where: the `planning` module, `PlanWriter`, `RuleCheck`; ADR 0011, ADR 0012, ADR 0014, ADR 0017; requirements R50, R83, R166 to R174, R178, R188.
