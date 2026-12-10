---
name: TopEnd
last_updated: 2026-12-10
---

# TopEnd Strategy

## Target problem

A self-directed adult who tracks nutrition, sleep and training has the data spread over apps that are siloed by data source, so no coach can reason over all of it. AI estimates, such as calories from a meal photo, are less accurate than marketed, and AI advice rarely shows the data behind it.

## Our approach

Build the data layer first: one private timeline per person, where AI proposes, the human confirms, and every recommendation cites the records that produced it. Build it in public as a standalone open-source product, one small explained step at a time.

## Who it's for

**Primary:** The self-directed adult - tracks nutrition, sleep and training, and is hiring TopEnd for an AI coach that explains itself.

## Key metrics

- **Tokens per meal photo** - input plus output tokens for one photo extraction, from the token-usage meter Spring AI records. Budget: 15,000 or fewer.
- **Wall-clock per meal photo** - time from photo to proposal. Budget: 5,000 ms or fewer (NFR-7 in the functional spec).
- **Articles published** - short articles published, each linked to a repo tag. Goal: one per day. Proposed — owner to confirm.
- **Dual-provider coverage** - share of AI samples that run on both Claude and OpenAI. Goal: all of them. Proposed — owner to confirm.
- **Estimator bias** - difference between the AI proposal and the confirmed value per meal (FR-NUT-2). Needs persistence first. Proposed — owner to confirm.

## Tracks

### Meal photo to confirmed nutrition

The first capture path: a photo becomes an AI proposal with macros and micronutrients, and the human confirms or edits it.

_Why it serves the approach:_ AI proposes, the human confirms; the confirm step is the accuracy mechanism.

### One durable timeline

The data layer: every record on one timeline per person, stored durably, with provenance, export and erasure.

_Why it serves the approach:_ The unified data layer is the moat, and a coach can only reason over what is stored.

### A coach that explains itself

Agents that plan and advise over the whole timeline and cite the records behind every recommendation.

_Why it serves the approach:_ It is what the persona hires TopEnd for; advice without its data is what the market already has.

### Learning in public

One short article per day, each tied to a repo tag, with every AI sample on both Claude and OpenAI.

_Why it serves the approach:_ It keeps every step small, explained and open to check.

## Milestones

- **Date open** - Persistence on MongoDB: confirmed data survives restarts and deploys ([ADR-0007](docs/adr/0007-mongodb-persistence.md)).
- **Date open** - The Sport Hub connector, once the platform's Integration Gateway exists ([ADR-0008](docs/adr/0008-standalone-connector-to-sport-hub.md)).

## Not working on

- Becoming part of the Sport Hub platform's codebase. TopEnd stays a standalone product.
- A shared database with the platform. TopEnd owns its data.
