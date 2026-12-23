# Meal photo to nutrition proposal

One photo becomes a proposal, stored as unconfirmed; it counts as a meal only once the owner confirms it (ADR 0011). Both are kept in MongoDB (ADR 0007). The food search is an in-process tool the model calls once for the whole plate (ADR 0002), and the answer comes back as provider-native structured output (ADR 0012).

```mermaid
sequenceDiagram
    actor O as Owner
    participant C as NutritionController
    participant S as ConsumptionService
    participant A as Extraction adapter
    participant M as Claude or OpenAI
    participant T as FoodSearchTool
    participant F as USDA FoodData Central
    participant D as MongoDB
    O->>C: POST /api/nutrition/proposals (photo, at most 10 MB)
    C->>S: proposeFromPhoto(photo, mimeType, takenAt, author)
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
    A-->>S: extraction (proposal, model, tokens)
    S->>D: reduced photo, proposal (unconfirmed)
    S-->>C: proposal
    C-->>O: 201 proposal
    O->>C: POST /api/nutrition/meals (proposalId, eatenAt, confirmed items)
    C->>S: confirm(proposalId, eatenAt, items, author)
    S->>D: meal with the proposal's id, version 1, proposal confirmed
    S-->>C: meal
    C-->>O: 201 meal
```
