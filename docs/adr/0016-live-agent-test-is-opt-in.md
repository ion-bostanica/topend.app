# 16. The live agent test runs only when an FDC key is set

Status: Accepted
Date: 2026-08-20

Why: The extraction agent can only be checked end to end against a real vision model and the real
FoodData Central API, which cost money and need keys a contributor may not have.

Decision: `ExtractionAgentIT` runs the real agent on two fixture photos (`photos/apple.jpg`,
`photos/meal.jpg`) and is enabled only when `FDC_API_KEY` is set
(`@EnabledIfEnvironmentVariable`); the provider follows `SPRING_AI_DEFAULT`. Every other test mocks
the port or the HTTP server (`FdcClientTest` with `MockRestServiceServer`).

## Consequences

- The default build needs no keys and spends nothing.
- A regression in the real agent shows only when someone runs the test with keys.
