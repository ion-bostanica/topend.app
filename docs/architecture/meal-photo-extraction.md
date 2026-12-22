# Meal photo to nutrition proposal

One photo becomes a proposal; nothing is stored until the owner posts the confirmed meal (ADR 0011). The food search is an in-process tool the model calls once for the whole plate (ADR 0002), and the answer comes back as provider-native structured output (ADR 0012).

```mermaid
sequenceDiagram
    actor O as Owner
    participant C as NutritionController
    participant S as ConsumptionService
    participant A as Extraction adapter
    participant M as Claude or OpenAI
    participant T as FoodSearchTool
    participant F as USDA FoodData Central
    O->>C: POST /nutrition/consumptions/extracts (photo, at most 10 MB)
    C->>S: extractFromPhoto(bytes, mimeType)
    S->>A: extract(image, mimeType)
    A->>M: system prompt + photo + searchFoods tool + output schema
    M->>A: tool call searchFoods(all food names)
    A->>T: searchFoods(queries)
    T->>F: GET /v1/foods/search, one per food, at the same time
    F-->>T: three candidates each, nutrients per 100 g
    T-->>A: candidates (fdcId, description, used nutrients only)
    A->>M: tool result
    M-->>A: picks (name, fdcId, quantity, unit, confidence)
    A->>A: totals = per-100 g value × quantity / 100
    A-->>S: ConsumptionProposal
    S-->>C: proposal
    C-->>O: 200 proposal
    O->>C: POST /nutrition/consumptions (confirmed items)
    C->>S: log(consumption)
    S-->>C: stored with a new id (in memory, ADR 0003)
    C-->>O: 201 consumption
```
