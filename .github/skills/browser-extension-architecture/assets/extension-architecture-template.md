# Browser Extension Architecture Template

## 1. Scope

- Product goal:
- Primary user action:
- Supported browsers:
- External systems:
- Security or compliance constraints:

## 2. Runtime Responsibility Matrix

| Runtime | Owns | Must Not Own | Notes |
| --- | --- | --- | --- |
| Popup / Side Panel |  |  |  |
| Options |  |  |  |
| Content Script |  |  |  |
| Background Service Worker |  |  |  |
| Offscreen / Native / Other |  |  |  |

## 3. Primary Sequence

1. User trigger:
2. Extraction step:
3. Enrichment or transformation step:
4. Persistence or sync step:
5. Success signal:

## 4. Message Contracts

| Sender | Receiver | Message Type | Payload | Response | Retry |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

## 5. Storage Design

| Key | Owner | Sensitivity | TTL / Refresh | Notes |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 6. Permissions Design

| Permission | Why Needed | Can It Be Reduced | Risk |
| --- | --- | --- | --- |
|  |  |  |  |

## 7. Failure and Fallback

| Failure | Detected By | Fallback | User Impact |
| --- | --- | --- | --- |
|  |  |  |  |

## 8. Module Layout

```text
src/
  background/
  contents/
  popup/
  options/
  lib/
  types/
```

## 9. Open Risks

-
