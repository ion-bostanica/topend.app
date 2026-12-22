# Postmortem: tool-loop tokens counted for the last round only

## Symptom

**Working and cost** showed too few tokens for every proposal that searched
foods, so one over the 15,000 top end could read "Inside both top ends."

## Root cause

`ExtractionAgent` read the usage of the final response and assumed the chat
model had summed every round. In Spring AI 2.0.0 the loop runs in
`ToolCallingAdvisor`, which returns the last round's response unchanged, so the
earlier rounds' usage was lost. The test stubbed a single round and could not
show it.

## Fix

A per-request `CallAdvisor` placed inside the loop, next to the model, adds up
the usage of each round.

Enforced by: api/src/test/java/app/topend/api/nutrition/adapter/out/ai/ExtractionAgentTextTest.java
