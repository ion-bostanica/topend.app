# TopEnd quality attributes

What the API has to stay good at, and the checks that show it. Commands run from the repository
root; the compile check needs JDK 26 (`java.version` in `api/pom.xml`).

| # | Attribute | Priority | Gate today |
|---|-----------|----------|------------|
| 1 | Provider portability | Mandatory | FF-P1 local and weekly in GitHub |
| 2 | Security | Mandatory | FF-S1 local and weekly in GitHub |
| 3 | Correctness | High | FF-C1 local and weekly in GitHub, FF-C2 weekly in GitHub |
| 4 | Durability | High | FF-D1 local and weekly in GitHub |
| 5 | Responsiveness | Medium | FF-R1 weekly in GitHub |
| 6 | Cost efficiency | Medium | FF-E1 weekly in GitHub |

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

**Statement** — A confirmed consumption survives a restart: meals are stored in MongoDB (ADR 0007).
FF-D1 saves a meal and its correction to a real database and reads them back over a new connection, as a
restarted API would. It restarts neither the API nor the database.

## 5. Responsiveness

**Statement** — A meal photo becomes a proposal in under 5 seconds (NFR-7 of the product vision).
Measured: 4.6 seconds for a one-food photo, 7.8 to 10.4 seconds for a full plate (release plan,
decision 37). FF-R1 times the agent alone, on a GitHub machine and after a first photo: not the
upload, the storing of the photo or the app's screen.

## 6. Cost efficiency

**Statement** — One meal photo costs a bounded number of tokens. Measured: 3,370 tokens for a
one-food photo, 8,755 to 17,012 for a full plate (release plan, decision 37), so FF-E1 can go over
its target in some weeks.

## Fitness functions

`CI step` names the step in GitHub that runs the check every week, as workflow file / job / step.
Where no step can run it, the cell says why.

FF-C2, FF-R1 and FF-E1 come from one weekly run of `ExtractionAgentIT` with two photos (ADR 0016), on the
default branch only. It needs the GitHub environment `live-agent-test`, limited to `main`, with the secrets
`ANTHROPIC_API_KEY` (a key of its own, with a monthly spending limit of at most 5 US dollars) and
`FDC_API_KEY`. Without a key, or without an answer from a service, all three read "not measured". They
have no local command here: by hand, `(cd api && ./mvnw test -Dtest=ExtractionAgentIT)` skips the test without
`FDC_API_KEY`, and Maven still reports success.

| Id | Check | Attribute | Runs in | Status today | Local command | Unit | Target | Warning level | CI step |
|---|---|---|---|---|---|---|---|---|---|
| FF-P1 | Both providers have an extraction adapter | Provider portability | Local, weekly in GitHub | Live | `grep -q 'implements VisionExtractionPort' api/src/main/java/app/topend/api/nutrition/adapter/out/ai/AnthropicExtractionAdapter.java && grep -q 'implements VisionExtractionPort' api/src/main/java/app/topend/api/nutrition/adapter/out/ai/OpenAiExtractionAdapter.java` | | | | quality.yml / checks / FF-P1 both providers have an extraction adapter |
| FF-S1 | No provider key committed | Security | Local, weekly in GitHub | Live | `! git grep -nE -e 'sk-ant-[A-Za-z0-9_-]{20,}' -e 'sk-(proj-)?[A-Za-z0-9]{32,}' -- .` | | | | quality.yml / checks / FF-S1 no provider key committed |
| FF-C1 | API compiles | Correctness | Local, weekly in GitHub | Live | `(cd api && ./mvnw -q compile)` | | | | quality.yml / checks / FF-C1 API compiles |
| FF-C2 | Live agent test finds at least one food in FoodData Central for each of its two photos (`ExtractionAgentIT`); not whether it is the right food or amount | Correctness | Local with keys, weekly in GitHub | Not measured until the keys exist | | | | | quality.yml / live-agent / FF-C2 each photo gives a food |
| FF-D1 | Confirmed meals are read back over a new database connection (`MongoMealStoreTest`); no restart of the API or the database | Durability | Local with Docker, weekly in GitHub | Live | `(cd api && ./mvnw -q test -Dtest=MongoMealStoreTest)` | | | | quality.yml / checks / FF-D1 confirmed meals are read back by a new connection |
| FF-R1 | One-food photo to proposal, seconds in the agent alone | Responsiveness | Local with keys, weekly in GitHub | Not measured until the keys exist | | seconds | 5 | 8 | quality.yml / live-agent / FF-R1 seconds for a one-food photo |
| FF-E1 | Tokens for one photo of a full plate | Cost efficiency | Local with keys, weekly in GitHub | Not measured until the keys exist | | tokens | 15000 | 20000 | quality.yml / live-agent / FF-E1 tokens for a full plate |
