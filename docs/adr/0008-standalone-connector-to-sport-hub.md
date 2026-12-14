# ADR-0008: TopEnd stays standalone and connects to Sport Hub as an external connector

Date: 2026-12-10 · Status: Accepted

## Context
The Sport Hub platform is a separate product. It plans an Integration Gateway: outside programs
connect to it as connectors, the way Strava or Garmin Connect do. TopEnd's domain is nutrition,
sleep and training data. The question was whether TopEnd becomes part of the platform or stays its
own product.

## Decision
Decided by the owner on 2026-12-10.
- TopEnd stays a standalone open-source product: its own repository, codebase, database and deploy.
  It works without the platform.
- TopEnd integrates with the Sport Hub platform as an external connector: its own OAuth client and
  scopes at the platform's identity provider, the platform's public API, and webhooks from the
  platform.
- No data leaves TopEnd without the athlete's consent. Consent is given per purpose, and the data
  stays exportable and erasable.
- The contract is open — defined by the platform's Integration Gateway. The platform's API does
  not exist yet, so scopes, endpoints, webhook events and the data schema are not fixed here.

## Consequences
- No shared code and no shared database with the platform. Nothing in TopEnd depends on the
  platform at build time or at run time.
- The connection is opt-in. A TopEnd user needs no platform account.
- No connector code is written until the Integration Gateway exists. A follow-up ADR records the
  contract then, and the C4 model gets the platform as an external system when the connector ships.
- Consent has to be stored before the first sync, so the connector comes after persistence
  ([ADR-0007](0007-mongodb-persistence.md)).
