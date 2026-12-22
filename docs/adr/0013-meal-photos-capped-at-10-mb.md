# ADR 0013: Meal photos are capped at 10 MB and rejected, never spilled to disk

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

A meal photo is held in memory up to 10 MB; a larger one is refused with 413 Content Too Large and
nothing is ever written to disk.

## Context

- When: 2026-08-20 — WebFlux's default multipart buffer (256 KB) is too small for a phone photo.
- The AI providers refuse large images anyway: Anthropic above 5 MB, OpenAI above 20 MB.

## Before / After

No structural change: a size limit and an error code on the existing upload path.

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. 10 MB in memory, larger refused with 413** (chosen) | memory per request bounded; no disk writes | photos of 5 to 10 MB pass and can still be refused by Anthropic | P2 × I1 = 2: Anthropic refuses a photo the API accepted |
| | B. Keep the 256 KB default buffer | no configuration | refuses a normal phone photo | P3 × I3 = 9: most meal photos rejected |
| | C. Spill large parts to disk | no size ceiling | disk use per request; providers refuse large images anyway | P2 × I2 = 4: disk fills with uploads no provider accepts |

## Consequences

- Memory per request stays bounded; nothing is written to disk.
- Photos between 5 and 10 MB pass the API and can still be refused by Anthropic.

## Mitigations

- A test checks that an 11 MB upload answers 413.

Where: `application.yaml` (`max-in-memory-size: 10MB`, `max-disk-usage-per-part: 0`, `max-parts: 2`), `MAX_PHOTO_BYTES`, `DataBufferLimitException`, `NutritionControllerTest`
