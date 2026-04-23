# Browser Extension Integration Template

## 1. Pipeline Overview

| Stage | Input | Output | Owner Module |
| --- | --- | --- | --- |
| Extract |  |  |  |
| Transform |  |  |  |
| Enrich |  |  |  |
| Route |  |  |  |
| Persist |  |  |  |

## 2. Normalized Contracts

### Extraction Result

```ts
type ExtractionResult = {
  title: string
  url: string
  content: string
  metadata?: Record<string, unknown>
}
```

### Routing Result

```ts
type RoutingResult = {
  destination: string
  confidence?: number
  fallbackUsed?: boolean
}
```

## 3. Adapters

| Adapter | Match Rule | Output Guarantees | Known Risks |
| --- | --- | --- | --- |
|  |  |  |  |

## 4. Provider Clients

| Client | Auth Mode | Timeout | Retry Policy | Rate Limit Rule |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 5. Error Taxonomy

| Error Class | Example | Recoverable | Downgrade Path |
| --- | --- | --- | --- |
| DOM drift |  |  |  |
| Timeout |  |  |  |
| Auth failure |  |  |  |
| Rate limit |  |  |  |

## 6. Observability

- Status events:
- Console or debug logs:
- Metrics to track:
