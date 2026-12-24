# TopEnd quality attributes

What the API has to stay good at, and the checks that show it. Commands run from the repository
root; the compile check needs JDK 26 (`java.version` in `api/pom.xml`).

| # | Attribute | Priority | Gate today |
|---|-----------|----------|------------|
| 1 | Provider portability | Mandatory | FF-P1 local and weekly in GitHub |
| 2 | Security | Mandatory | FF-S1 local and weekly in GitHub |
| 3 | Correctness | High | FF-C1 local and weekly in GitHub, FF-C2 opt-in |
| 4 | Durability | High | FF-D1 not met (in-memory store) |
| 5 | Responsiveness | Medium | FF-R1 not measured |
| 6 | Cost efficiency | Medium | FF-E1 not measured |

## 1. Provider portability

**Statement** — Every AI feature runs on both Claude and OpenAI, switched by `spring.ai.default`
alone (ADR 0001).

## 2. Security

**Statement** — API keys (Anthropic, OpenAI, FoodData Central) come from the environment or the
gitignored `api/config/`, never from a committed file; uploads are bounded (ADR 0013).

## 3. Correctness

**Statement** — The build compiles and the tests pass; the AI proposal resolves foods against
FoodData Central and is never stored without a person's confirmation (ADR 0011).

## 4. Durability

**Statement** — A confirmed consumption survives a restart. Not met today: the store is in memory
(ADR 0003).

## 5. Responsiveness

**Statement** — A meal photo becomes a proposal in under 5 seconds (NFR-7 of the product vision).

## 6. Cost efficiency

**Statement** — One meal photo costs a bounded number of tokens; the article 3 draft measured
roughly 150,000 to 250,000 tokens per photo today.

## Fitness functions

`CI step` names the step in GitHub that runs the check every week, as workflow file / job / step.
Where no step can run it, the cell says why.

| Id | Check | Attribute | Runs in | Status today | Local command | Unit | Target | Warning level | CI step |
|---|---|---|---|---|---|---|---|---|---|
| FF-P1 | Both providers have an extraction adapter | Provider portability | Local, weekly in GitHub | Live | `grep -q 'implements VisionExtractionPort' api/src/main/java/app/topend/api/nutrition/adapter/out/ai/AnthropicExtractionAdapter.java && grep -q 'implements VisionExtractionPort' api/src/main/java/app/topend/api/nutrition/adapter/out/ai/OpenAiExtractionAdapter.java` | | | | quality.yml / checks / FF-P1 both providers have an extraction adapter |
| FF-S1 | No provider key committed | Security | Local, weekly in GitHub | Live | `! git grep -nE -e 'sk-ant-[A-Za-z0-9_-]{20,}' -e 'sk-(proj-)?[A-Za-z0-9]{32,}' -- .` | | | | quality.yml / checks / FF-S1 no provider key committed |
| FF-C1 | API compiles | Correctness | Local, weekly in GitHub | Live | `(cd api && ./mvnw -q compile)` | | | | quality.yml / checks / FF-C1 API compiles |
| FF-C2 | Live agent test resolves at least one food per fixture photo (`ExtractionAgentIT`) | Correctness | Local, with keys | Opt-in | | | | | cannot be measured: needs the providers' keys |
| FF-D1 | Confirmed consumptions survive a restart | Durability | — | Not met | | | | | cannot be measured: not built yet |
| FF-R1 | Photo to proposal, seconds | Responsiveness | — | Not measured | | | | | cannot be measured: nothing records it yet |
| FF-E1 | Tokens per meal photo | Cost efficiency | — | Not measured | | | | | cannot be measured: nothing records it yet |
