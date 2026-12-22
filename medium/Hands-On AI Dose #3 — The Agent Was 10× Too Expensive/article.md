# Hands-On AI Dose #3 — The Agent Was 10× Too Expensive. Here Are the Receipts.

*Put a meter on the agentic loop, find out where the tokens really go, and cut the cost of one meal photo by 10×. Before and after numbers come from the same two photos.*

![Featured image](screens/featured.png)

---

*Previous: Hands-On AI Dose #2 — Your First AI Tool and the Agent That Calls It (link: TODO before publishing) · [Dose #1 — Two AI Providers, One Spring Boot Endpoint](https://medium.com/@kemonoske/hands-on-ai-dose-1-two-ai-providers-one-spring-boot-endpoint-98af965ec7fa?sk=bc70994c9dd1d1c6516d139c42b40828)*

## The problem

Dose #2 ended with a meter reading and a confession. The meal-photo agent works on both providers, but one busy plate cost a small fortune in tokens. I had a theory about why: *the agentic loop replays the whole conversation on every tool round, so cost grows quadratically with the number of foods on the plate*. I even put a number on it in the draft for this article: **30× too expensive**.

Both the theory and the number were wrong. That's the lesson of this dose: **measure first, and only then fix**.

## Step 1 — Put a meter on every model call

You can't cut a bill you can't read. Spring AI already wraps every chat-model call in a Micrometer **observation**. When a `MeterRegistry` is on the classpath (Spring Boot Actuator), each call adds to a counter named `gen_ai.client.token.usage`, tagged with the provider, the model and the token type (`input` / `output`).

All it takes to read the counter is one line of config:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,metrics   # metrics stays behind the owner sign-in
```

`GET /actuator/metrics/gen_ai.client.token.usage?tag=gen_ai.token.type:input` now returns a number. The opt-in live test (`ExtractionAgentIT`) reads the same counter before and after each photo and logs the difference:

```java
private double tokens(String type) {
    return meters.find("gen_ai.client.token.usage")
        .tag("gen_ai.token.type", type)
        .counters().stream()
        .mapToDouble(Counter::count)
        .sum();
}
```

For a per-round breakdown I added one `ObservationHandler` in a throwaway test. Its `onStop` reads each `ChatModelObservationContext`'s response usage. That breakdown is what changed my mind.

## Step 2 — Read the receipts before touching anything

I checked out tag `0.2.0` (exactly the Dose #2 code) and ran the two fixture photos through **Claude Haiku 4.5**:

| Photo (0.2.0) | Model rounds | Input tokens | Output tokens |
|---|---|---|---|
| Red apple | 2 | 15,575 | 503–578 |
| Bibimbap | 2 | 94,482–98,862 | 1,976–2,023 |

**Two rounds**, not eleven. Haiku doesn't call `searchFood` once per round. It asks for all eight or nine lookups **in parallel** in its first reply, Spring AI runs them all, and the second round carries every result back. So the quadratic replay I blamed barely happens with this model.

Here's where the bibimbap's 96k input tokens actually went:

- Round 1: **3,017** tokens: the prompt, the photo and the tool definition.
- Round 2: **95,845** tokens, of which about 92,000 are **tool results**.

Each `searchFood` call returned 5 candidate foods, and every candidate carried FDC's *entire* nutrient array: dozens of entries, each with an id, a name, a unit and a value. Multiply that by 9 foods and you have about 30 pages of JSON that the model reads once and mostly ignores.

The output side had its own waste. The model was doing the **nutrient math itself**: per-100 g value × quantity / 100, for kcal, nine macro fields and every micronutrient of every item. That's about 2,000 output tokens of arithmetic, and output tokens cost 5× as much as input tokens on Haiku.

## Step 3 — The fix, lever by lever

The commit is small (one tag, `0.3.0`), but it pulls four levers.

### Lever 1: return only what the model needs

The model needs three things from a candidate: an id, a description to judge the match, and a hint of the nutrients. So `FoodSearchTool` now returns the **top 3** candidates, each projected to the 15 nutrients our proposal actually fills:

```java
public record FoodCandidate(long fdcId, String description, Map<String, Double> per100) {

    public static FoodCandidate from(FdcClient.FoodSearchResult result) {
        Map<String, Double> per100 = new LinkedHashMap<>();
        for (FdcNutrient nutrient : FdcNutrient.values()) {
            firstValue(result.foodNutrients(), nutrient)
                .ifPresent(value -> per100.put(nutrient.key(), value));
        }
        return new FoodCandidate(result.fdcId(), result.description(), per100);
    }
}
```

`FdcNutrient` is an enum keyed by FDC nutrient id: energy, protein, fat (total, saturated, mono, poly), carbs (total, sugars, fiber, starch), iron, calcium, potassium, sodium and vitamin C. Anything else FDC sends never reaches the model.

### Lever 2: one tool call for the whole plate

```java
@Tool(description = "Search USDA FoodData Central for every food on the plate in one call. Returns, per query, "
        + "up to 3 candidate foods with their fdcId, description and per-100 g/ml nutrient values.")
public List<FoodMatches> searchFoods(
        @ToolParam(description = "Plain food names, one per food, e.g. ['red apple', 'grilled chicken breast']")
        List<String> queries) {
    return queries.stream().map(this::search).toList();
}
```

Haiku was already batching through parallel calls, but that is model behaviour you don't control: another model, or the same one on another day, may go one food per round. A tool that takes a **list** makes "one round for the whole plate" part of the contract, not luck.

### Lever 3: take the math away from the model

The model now returns a smaller record, `ExtractedMeal`: name, fdcId, quantity, unit, liquid, confidence. No nutrients. The prompt says so plainly:

```
3. Do not compute nutrients: the service computes them from the fdcId and the quantity.
```

Java does the arithmetic from the candidates the tool already fetched. The tool instance lives for one extraction and remembers every candidate it returned, so there's no second FDC call:

```java
public double totalFor(FdcNutrient nutrient, double quantity) {
    Double value = per100.get(nutrient.key());
    return value == null ? 0 : Math.round(value * quantity) / 100.0;
}
```

The public `ConsumptionProposal` response doesn't change, so the client never notices. Better still, the totals are now **exact**: a model doing floating-point math in its head drifts, and `ProposalAssemblerTest` pins the Java version to the cent. An fdcId the tool never returned can't smuggle in invented numbers either: it falls back to `null` and zero nutrients, and the human-confirmation step (FR-NUT-2) catches it.

### Lever 4: prompt caching (and why it didn't fire)

The instructions moved from the user message to the **system** message, and the Anthropic adapter opts into caching:

```java
AnthropicChatOptions.builder()
    .cacheOptions(AnthropicCacheOptions.builder()
        .strategy(AnthropicCacheStrategy.SYSTEM_AND_TOOLS)
        .build())
```

The receipts show `cacheRead=0` on every round. That's not a bug: once levers 1–3 shrank everything, the system prompt plus the tool definition fell **below the model's minimum cacheable prefix length**. Caching pays off on big, stable prefixes. We no longer have one. I'm keeping the option on because it costs nothing and kicks in when the prompt grows. OpenAI caches long prefixes on its own, with no code needed.

## Step 4 — The receipts

Same two photos, same model, same test, two runs per build:

| Photo | | Input tokens | Output tokens | ≈ Cost (Haiku 4.5) |
|---|---|---|---|---|
| Red apple | 0.2.0 | 15,575 | 503–578 | ~1.8¢ |
| | **0.3.0** | **5,297** | **116** | **~0.6¢** |
| Bibimbap | 0.2.0 | 94,482–98,862 | 1,976–2,023 | ~10.7¢ |
| | **0.3.0** | **7,524–8,844** | **490–616** | **~1.1¢** |

On the busy plate: **11.8× fewer input tokens, 3.6× fewer output tokens, ~10× cheaper**. The bibimbap now costs about a cent on Haiku. On a frontier model priced 5–15× higher, that's the difference between "a dime per meal" and "a dollar per meal".

What it cost in capability: nothing I could measure. Both builds found the same kind of plate (8–10 items, most with real FDC matches), and one new run also caught the gochujang sauce. It got faster too: 25 s → 12 s on the bibimbap, because there are fewer tokens to read and write.

## Things to consider

- **Your mental model of the loop is a hypothesis.** I was sure about "quadratic replay". The per-round counter said "two rounds, one giant tool result" in the first minute. Put the meter in before the fix, not after.
- **A tool result is a prompt you didn't write.** Whatever your tool returns, the model reads it, and you pay for it, on every later round. Design it like a public API: the fields the caller needs, nothing more.
- **Don't make the model do arithmetic you can do in Java.** It's slower, it costs output tokens (the expensive kind), and it's less accurate.
- **Prompt caching has a floor.** Below the minimum prefix length, the cache options do nothing. Check `cacheReadInputTokens` in the usage before you count on that discount.
- **Models deprecate under you.** The OpenAI half of this measurement didn't run: `gpt-5-mini`, Dose #2's model, now returns `404 deprecated`. The production default is Anthropic, so nothing broke, but a provider switch would have. (Issue #22.)

## Code

Everything is tagged: [github.com/ion-bostanica/topend.app @ 0.3.0](https://github.com/ion-bostanica/topend.app/tree/0.3.0). The raw measurement lines are in this article's folder (`materials-token-receipts.log`).

## Next

The agent is now cheap enough to run on every meal. Next it needs somewhere to put them: the meals and daily targets work turns proposals into a log you can look back on.
