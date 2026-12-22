# ADR 0015: Each published article is a repository tag

**Status:** Accepted
**Date:** 2026-08-19
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

Each article ships with a tag on the commit it describes, so a reader always finds the code exactly
as the article describes it.

## Context

- When: 2026-08-19 — the project is built in public, and article 1 was published.
- A reader of an article needs the code exactly as the article describes it.
- Tags so far: 0.1.0 for article 1 (2026-08-19), 0.2.0 for article 2 (2026-08-20).

## Before / After

No structural change: a release rule; article drafts and their assets stay under the articles folder.

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. One tag per article** (chosen) | later refactors never break an article's code; each article is one tag from the last | one tag to remember per article | P1 × I2 = 2: an article ships without its tag |
| | B. No tags, readers follow the main branch | nothing to do | the code moves on past what the article describes | P3 × I2 = 6: readers find code that no longer matches the article |

## Consequences

- Later refactors never break an article's code.
- Each article's scope is one tag apart from the previous one, which keeps steps small.

## Mitigations

- The README states the rule ("Each published article is tagged").

Where: tags `0.1.0` (beba3ad), `0.2.0` (5f4f9a6), `medium/`, `README.md`
