# 14. Blocking AI and food-search calls run on the bounded-elastic scheduler

Status: Accepted
Date: 2026-08-20

Why: The API is WebFlux, but Spring AI's `ChatClient.call()` and its tool loop are blocking, and
the food-search tool runs inside that loop.

Decision: Each extraction adapter wraps the whole chat call in `Mono.fromCallable(...)` with
`subscribeOn(Schedulers.boundedElastic())`. `FdcClient` uses the blocking `RestClient`, since it
only ever runs inside the tool loop on that scheduler.

## Consequences

- Event-loop threads are never blocked by a model or FDC call.
- Concurrency of extractions is bounded by the bounded-elastic pool.
