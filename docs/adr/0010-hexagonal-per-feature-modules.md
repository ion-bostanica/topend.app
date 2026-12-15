# 10. Hexagonal modules per feature

Status: Accepted
Date: 2026-08-18

Why: The API grows one feature per article, and each AI feature has to run on both Claude and
OpenAI without provider code leaking into the use case.

Decision: Each feature is one package under `app.topend.api.<feature>` with the same inner shape:
`domain` (records), `application` (the use-case service), `application/port/in` (the use-case
interface the web adapter calls), `application/port/out` (what the use case needs from outside),
`adapter/in/web` (controllers) and `adapter/out/<system>` (one adapter per outside system). The
hello-world feature of article 1 used it (commit ddb2c05, removed in 3a3a1ab) and the nutrition
feature of article 2 uses it (commit 7b15483).

## Consequences

- A provider is added or swapped by writing one out-adapter; the controller and service do not change.
- Persistence lands later as a new out-port and adapter (ADR 3).
- Small features carry more files than a flat layout would.
