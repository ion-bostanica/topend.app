# ADR 0014: Blocking AI and food-search calls run on the bounded-elastic scheduler

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none
**Amended:** 2026-12-22, the searches of one tool call run at the same time on virtual threads; the tool loop waits for them on the bounded-elastic thread

## Decision

Each extraction adapter runs its whole blocking chat call, tool loop included, on the bounded-elastic
scheduler; the food-search client stays blocking because it only runs inside that loop.

## Context

- When: 2026-08-20 — the API is WebFlux, but Spring AI's chat call and its tool loop are blocking.
- The food-search tool runs inside that tool loop.

## Before / After

```mermaid
flowchart LR
  E[Event loop] --> A[Extraction adapter]
  A --> C[Chat call and tool loop]
  C --> F[Food-search client]
```

```mermaid
flowchart LR
  E[Event loop] --> A[Extraction adapter]
  A -->|hands off| B[Bounded-elastic scheduler, new]
  B --> C[Chat call and tool loop]
  C --> F[Food-search client]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Whole chat call on bounded-elastic** (chosen) | event-loop threads never blocked by a model or food-search call | concurrent extractions bounded by the pool | P2 × I2 = 4: extractions queue when the pool is full |
| | B. Call the blocking chat client on the event loop | no scheduler hand-off | blocks event-loop threads for a whole model call | P3 × I3 = 9: the whole API stalls while a model answers |

## Consequences

- Event-loop threads are never blocked by a model or food-search call.
- Concurrency of extractions is bounded by the bounded-elastic pool.

## Mitigations

- The food-search client uses the blocking REST client only because it never runs outside that scheduler.

Where: `Mono.fromCallable(...)`, `subscribeOn(Schedulers.boundedElastic())`, `ChatClient.call()`, `FdcClient`, `RestClient`
