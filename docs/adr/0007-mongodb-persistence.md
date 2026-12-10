# ADR-0007: MongoDB persistence, now

Date: 2026-12-10 · Status: Accepted · Supersedes [ADR-0003](0003-in-memory-persistence-until-data-model-approved.md)

## Context
ADR-0003 kept confirmed consumptions in memory until the data model settled. Data is lost on every
restart, so it is lost on every deploy. The reactive MongoDB starter
(`spring-boot-starter-data-mongodb-reactive`) is already in `api/pom.xml`, and `api/compose.yaml`
already starts `mongo:8` for local development. Neither is used by the code yet.

The options were scored as probability (1–3) × impact (1–3):

| Option | Risk |
|---|---|
| 1. Stay in memory; decide when the data model is approved, with PostgreSQL as the default candidate | 1×2 = 2: the decision stays open a little longer. |
| 2. MongoDB now | 2×2 = 4: one more data technology to run; weaker for time-series aggregates and for erasure across documents. |
| 3. The same database engine as the Sport Hub platform | 2×2 = 4: couples TopEnd to the platform's operations. |

## Decision
MongoDB now (option 2). Decided by the owner on 2026-12-10. TopEnd persists its data in MongoDB
through the reactive starter already on the classpath. The swap path from ADR-0003 stands: a
repository out-port and a Mongo adapter matching `docs/dbml/nutrition.dbml`; the controller and
service layers stay untouched.

## Consequences
- This ADR ships no code. Until the persistence code lands, the store stays in memory and the C4
  model and the DBML stay as they are.
- Once the persistence code lands, the production compose gets a MongoDB container, and the
  MongoDB health indicator is on in production.
- Data survives restarts and deploys.
- Personal and health data get an export path and an erasure path from the first persisted record.
- The accepted risk stays visible: time-series aggregates and erasure across documents need care
  in the document design.
