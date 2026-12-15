# 12. The proposal comes back as provider-native structured output

Status: Accepted
Date: 2026-08-20

Why: The extraction agent's answer has to map onto a typed record on both providers, without
parsing free text.

Decision: The `ConsumptionProposal` record, with `@JsonPropertyDescription` on its fields, is the
output schema. Both extraction adapters call
`.entity(ConsumptionProposal.class, params -> params.useProviderStructuredOutput())`, so Spring AI
sends the schema natively (Anthropic output format, OpenAI `json_schema`).

## Consequences

- The field descriptions are the model's instructions for each field, kept beside the type.
- A change to the record changes what both models are asked for.
