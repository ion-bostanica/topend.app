# ADR 0001: Spring AI starters over raw provider SDKs

**Status:** Accepted
**Date:** 2026-08-19
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

Standardize on the Spring AI starters: one tool and chat-client model for Claude and OpenAI, the
provider picked by one config switch, provider-specific code kept inside its own adapter.

## Context

- When: 2026-08-19 — the code that shipped uses the Spring AI 2.0 starters, while article #1 was framed around the raw provider SDKs.
- Every AI feature must work with both Claude and OpenAI.
- The rule "no shared provider-specific logic" has to hold.

## Before / After

```mermaid
flowchart LR
  F[Nutrition feature] --> AA[Anthropic adapter]
  F --> OA[OpenAI adapter]
  AA -->|raw SDK| C[Claude]
  OA -->|raw SDK| O[OpenAI]
```

```mermaid
flowchart LR
  F[Nutrition feature] -->|config switch picks one| AA[Anthropic adapter]
  F -->|config switch picks one| OA[OpenAI adapter]
  AA --> S[Spring AI chat client, new]
  OA --> S
  S --> C[Claude]
  S --> O[OpenAI]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Spring AI starters for both providers** (chosen) | tool calling, multimodal input and structured output written once, run on both | depends on Spring AI keeping pace with provider features | P2 × I2 = 4: a provider feature is missing from the abstraction |
| | B. Raw provider SDKs, as article #1 framed it | direct access to every provider feature | every feature written twice, once per SDK | P2 × I2 = 4: the two providers' code drifts apart |

## Consequences

- Tool calling, multimodal input and structured output are written once and run on both providers.
- The project depends on Spring AI's abstraction keeping pace with provider features.

## Mitigations

- Escape hatch: a provider-specific options class (such as the Anthropic chat options) used inside that provider's adapter only.

Where: `spring.ai.default`, `api/src/main/java/app/topend/api/nutrition/adapter/out/ai/AnthropicExtractionAdapter.java`, `api/src/main/java/app/topend/api/nutrition/adapter/out/ai/OpenAiExtractionAdapter.java`, `AnthropicChatOptions`
