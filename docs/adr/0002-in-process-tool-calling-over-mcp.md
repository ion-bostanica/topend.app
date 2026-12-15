# ADR 0002: In-process tool calling over an MCP server

**Status:** Accepted
**Date:** 2026-08-19
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

Food search is an in-process tool definition on the chat call, not an MCP server: its only consumer is
our own agent in the same JVM, and a server adds protocol, transport and deployment for no current benefit.

## Context

- When: 2026-08-19 — the extraction agent must be able to call the food search (USDA FoodData Central).
- The only consumer today is our own agent, running in the same JVM.

## Before / After

```mermaid
flowchart LR
  A[Extraction agent] --> L[Chat model]
  T[Food search] --> U[USDA FoodData Central]
```

```mermaid
flowchart LR
  A[Extraction agent] -->|tool on the chat call| L[Chat model]
  A -->|in-process call, new| T[Food search]
  T --> U[USDA FoodData Central]
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. In-process tool definition** (chosen) | simplest wiring; Spring AI turns one tool into both providers' tool formats | no outside client can call it | P1 × I1 = 1: an external client needs food search before it is wrapped |
| | B. MCP server (Spring AI MCP server starter) | callable by external clients | network protocol, transport and deployment surface for zero current benefit | P2 × I2 = 4: a new service to run with only one consumer |

## Consequences

- Simplest possible wiring: the same tool becomes Anthropic tools and OpenAI function definitions.

## Mitigations

- If an external client (Claude Desktop, say) ever needs food search, wrap the same tool bean with the Spring AI MCP server starter; the tool code does not change.

Where: `api/src/main/java/app/topend/api/nutrition/adapter/out/fdc/FoodSearchTool.java`, `spring-ai-starter-mcp-server-webflux`
