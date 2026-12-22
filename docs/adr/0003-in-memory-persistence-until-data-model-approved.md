# ADR 0003: In-memory persistence until the data model settles

**Status:** Superseded by [ADR-0007](0007-mongodb-persistence.md)
**Date:** 2026-08-19
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

Confirmed consumptions live in an in-memory map behind the use-case service. The DBML file is the
canonical model; no Mongo repositories or documents until the model has survived real usage.

## Context

- When: 2026-08-19 — the consumptions endpoint stores confirmed consumptions and needs somewhere to keep them.
- The nutrition data model was just designed, in DBML.
- MongoDB is on the classpath but unused.

## Before / After

```mermaid
flowchart LR
  C[Consumptions endpoint] --> S[Consumption service]
  M[(MongoDB, on the classpath, unused)]
```

```mermaid
flowchart LR
  C[Consumptions endpoint] --> S[Consumption service]
  S --> H[(In-memory map, new)]
  M[(MongoDB, on the classpath, unused)]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. In-memory map behind the service** (chosen) | no persistence code while the model may still change | data lost on restart | P3 × I1 = 3: stored consumptions vanish on every restart |
| | B. Mongo repositories and documents now, from the DBML | data survives restarts | persistence built on a model that has not met real usage | P2 × I2 = 4: repositories and documents rewritten when the model changes |

## Consequences

- Data is lost on restart; acceptable for the current article scope.

## Mitigations

- Swap path: add a repository out-port and a Mongo adapter matching the DBML; the controller and service layers stay untouched.

Where: `POST /nutrition/consumptions`, `api/src/main/java/app/topend/api/nutrition/application/ConsumptionService.java`, `docs/dbml/nutrition.dbml`
