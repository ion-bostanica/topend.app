# ADR 0012: The proposal comes back as provider-native structured output

**Status:** Accepted
**Date:** 2026-08-20
**Deciders:** unknown
**Supersedes:** none
**Amends:** none

## Decision

The proposal record, with a description on each field, is the output schema; both extraction
adapters ask Spring AI to send it natively to the provider, so the answer maps onto a typed record.

## Context

- When: 2026-08-20 — the extraction agent's answer has to map onto a typed record on both providers.
- The answer must not be parsed out of free text.

## Before / After

No structural change: the call path stays the same; only the format the model is asked to answer in changes.

## Options

| | Option | Pros | Cons | Risk (P × I) |
|---|---|---|---|---|
| ✅ | **A. Provider-native structured output from the record** (chosen) | field descriptions live beside the type; both providers get the same schema | a record change changes what both models are asked for | P2 × I2 = 4: a field edit silently changes both models' instructions |
| | B. Free-text answer, parsed | no schema to keep | parsing breaks on any wording change | P3 × I2 = 6: answers that do not parse into the record |

## Consequences

- The field descriptions are the model's instructions for each field, kept beside the type.
- A change to the record changes what both models are asked for.

## Mitigations

- The descriptions sit on the record's fields, so a field change and its instruction change show in the same diff.

Where: `ConsumptionProposal`, `@JsonPropertyDescription`, `.entity(ConsumptionProposal.class, params -> params.useProviderStructuredOutput())`, Anthropic output format, OpenAI `json_schema`
