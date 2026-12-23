# Postmortem: a thinking block read as the meal

## Symptom

With `claude-sonnet-5-6` two of three meal photos failed with
`MismatchedInputException: No content to map due to end-of-input`. The model
was changed because `claude-haiku-4-5` took chocolate-covered peanuts for
beans or olives, and said it was sure.

## Root cause

Sonnet 5.6 may think before it answers, and the API refuses to switch that off
(400, "thinking.type.disabled is not supported for this model"). Spring AI
2.0.0 (`AnthropicChatModel`) turns the thinking block into a `Generation` of its
own with empty text, first in the list, and `ChatClient.responseEntity` reads
only the first one. The mocked model in our tests always gave one generation,
so a change of model name looked safe.

## Fix

The advisor next to the model in `ExtractionAgent`, inside the tool loop, drops
the generations that hold only thinking: no tool call, and `signature` or
`data` (redacted) in the metadata. The response metadata stays, so the thinking
still counts in the tokens. A round of thinking alone is passed on unchanged.

## Lesson

A model name is not only configuration: another model may answer in another
shape. Run `ExtractionAgentIT` with live keys before such a change ships.

Enforced by: api/src/test/java/app/topend/api/nutrition/adapter/out/ai/ExtractionAgentTextTest.java
