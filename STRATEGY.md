---
name: TopEnd
last_updated: 2026-12-22
---

# TopEnd Strategy

## Target problem

A self-directed adult who tracks nutrition, sleep and training has the data spread over apps that are siloed by data source, so no coach can reason over all of it. AI estimates, such as calories from a meal photo, are less accurate than marketed, and AI advice rarely shows the data behind it.

## Our approach

Build the data layer first: one private timeline per person, where AI proposes, the human confirms, and every recommendation cites the records that produced it. Build it in public as a standalone open-source product, one small explained step at a time.

## Who it's for

**Primary:** The self-directed adult - tracks nutrition, sleep and training, and is hiring TopEnd for an AI coach that explains itself.

**First release:** the owner only (decision 1 of `docs/plans/2026-12-13-001-feat-first-release-plan.md`). It replaces the owner's prototype routine on real data, signed in with the owner's Google account. No sign-up and no other users.

## Key metrics

The three measures, confirmed by the owner on 2026-12-13 (decision 13 of the first-release plan):

- **Estimator error per meal** - the measured difference between the AI proposal and the confirmed value for each meal (FR-NUT-2). Kept from step 2, when meals are stored.
- **Both providers for every AI feature** - every AI feature runs on both Claude and OpenAI. Goal: all of them.
- **Articles published** - one short article per AI feature, each linked to a repo tag. Steps with no AI work get none (owner, 2026-12-22).

Budgets each meal photo stays within:

- **Tokens per meal photo** - input plus output tokens for one photo extraction, from the token-usage meter Spring AI records. Budget: 15,000 or fewer.
- **Wall-clock per meal photo** - time from photo to proposal. Budget: 5,000 ms or fewer (NFR-7 in the functional spec).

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

One short article per AI feature, each tied to a repo tag, with every AI feature on both Claude and OpenAI. Non-AI work, such as the step-1 foundation, gets no article.

_Why it serves the approach:_ It keeps every step small, explained and open to check.

## Milestones

- **Date open** - First release, step 1: the owner signs in with Google at one production address on phone and laptop and sees the installed app's shell ([ADR-0009](docs/adr/0009-google-sign-in.md)).
- **Date open** - First release done: all seven steps live and passing their checks (decision 12).
- **Date open** - Persistence on MongoDB: confirmed data survives restarts and deploys ([ADR-0007](docs/adr/0007-mongodb-persistence.md)).
- **Date open** - The Sport Hub connector, once the platform's Integration Gateway exists ([ADR-0008](docs/adr/0008-standalone-connector-to-sport-hub.md)).

## Not working on

- Other users in the first release: no sign-up, no accounts beyond the owner's.
- Becoming part of the Sport Hub platform's codebase. TopEnd stays a standalone product.
- A shared database with the platform. TopEnd owns its data.
