# ADR 0027: Each feature names its own OpenAI model

**Status:** Accepted
**Date:** 2026-12-31
**Deciders:** Owner
**Supersedes:** none
**Amends:** none

## Decision

On OpenAI, meals run on `gpt-6-luna` without extra reasoning and plans on `gpt-6.1-terra`. Both stay on the interface TopEnd already uses, and one setting still switches every feature between Claude and OpenAI.

## Context

- When: 2026-12-31 — OpenAI shut down `gpt-5-mini`, the only OpenAI model TopEnd names, on 2026-12-11. Switching to OpenAI fails today (issue 22).
- OpenAI names `gpt-6.1-terra` as the successor. It accepts tools only on a newer interface that the Spring AI version in use does not offer for chat.
- A meal needs a tool for the food search; a plan needs none.
- `gpt-6-luna` accepts tools on the present interface when reasoning is off. Read in OpenAI's documents, not yet run.

## Before / After

```mermaid
flowchart LR
  M[meals] --> O["gpt-5-mini, shut down"]
  M --> C[Claude]
```

```mermaid
flowchart LR
  M[meals] --> L["gpt-6-luna (new)"]
  M --> C[Claude]
  P["plans (new)"] --> T["gpt-6.1-terra (new)"]
  P --> C
```

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. One OpenAI model per feature** (chosen) | Works on the present interface; the stronger model writes the plans | Two names to look after | P2 × I2 = 4: meals are estimated less well without reasoning |
| | B. `gpt-6-luna` for both | One name, lowest price | Weaker plans | P2 × I2 = 4: more plans fail the rules three times |
| | C. Move to OpenAI's newer interface | One model, the named successor | Our own client code beside Spring AI | P2 × I3 = 6: meals break on both providers while it is changed |

## Consequences

- The names are settings, so a later shutdown is a changed setting.
- Requests ask OpenAI not to save the answer. OpenAI keeps abuse logs for up to 30 days and does not train on the data by default.
- Claude stays the default and its model does not change.

## Mitigations

- Both features are run once on OpenAI with invented data before the step counts as delivered.
- A test fails when a request to OpenAI for a meal turns reasoning on or uses a setting the model refuses.

Where: `application.yaml`, `OpenAiExtractionAdapter`, the `planning` AI adapters; ADR 0001, ADR 0012; issue 22; requirements R15, R16, R189, AE3.
