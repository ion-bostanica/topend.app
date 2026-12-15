# 13. Meal photos are capped at 10 MB and rejected, never spilled to disk

Status: Accepted
Date: 2026-08-20

Why: WebFlux's default multipart buffer (256 KB) is too small for a phone photo, and the AI
providers refuse large images anyway (Anthropic 5 MB, OpenAI 20 MB).

Decision: `application.yaml` sets `max-in-memory-size: 10MB`, `max-disk-usage-per-part: 0` and
`max-parts: 2`; the controller joins at most 10 MB (`MAX_PHOTO_BYTES`) and maps
`DataBufferLimitException` to 413 Content Too Large. `NutritionControllerTest` checks an 11 MB
upload answers 413.

## Consequences

- Memory per request stays bounded; nothing is written to disk.
- Photos between 5 and 10 MB pass the API and can still be refused by Anthropic.
