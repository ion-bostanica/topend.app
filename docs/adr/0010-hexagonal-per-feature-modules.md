# ADR 0010: Hexagonal modules per feature

**Status:** Accepted
**Date:** 2026-08-18
**Deciders:** unknown
**Supersedes:** none
**Amends:** none
**Amended by:** ADR 0018 (export and erase are a module of their own)

## Decision

Each feature is one package with the same inner shape: domain, a use-case service behind an in-port,
out-ports, web adapters in, and one out-adapter per outside system; so provider code never leaks into the use case.

## Context

- When: 2026-08-18 — the API grows one feature per article.
- Each AI feature has to run on both Claude and OpenAI without provider code leaking into the use case.
- The hello-world feature of article 1 used this shape, and the nutrition feature of article 2 uses it.

## Before / After

```mermaid
flowchart LR
  W[Controller] --> S[Use-case service]
  S --> P[Provider SDK]
```

```mermaid
flowchart LR
  W[Controller, web adapter in] --> I[In-port, new]
  I --> S[Use-case service]
  S --> O[Out-port, new]
  O --> A[Out-adapter per system, new]
  A --> P[Provider SDK]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Hexagonal package per feature** (chosen) | a provider is added or swapped by one out-adapter; controller and service unchanged | small features carry more files | P2 × I1 = 2: small features pay for files they barely use |
| | B. Flat layout | fewer files | provider code can reach the use case | P2 × I2 = 4: provider-specific logic spreads into shared code |

## Consequences

- A provider is added or swapped by writing one out-adapter; the controller and service do not change.
- Persistence lands later as a new out-port and adapter (in-memory persistence until the data model settles, ADR 0003).
- Small features carry more files than a flat layout would.

## Mitigations

- Every feature follows the same inner shape, so the extra files are always in the same places.

Where: `app.topend.api.<feature>`, `domain`, `application/port/in`, `application/port/out`, `adapter/in/web`, `adapter/out/<system>`, commits ddb2c05, 3a3a1ab, 7b15483, ADR 0003
