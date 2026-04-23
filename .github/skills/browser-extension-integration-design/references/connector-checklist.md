# Connector Design Checklist

## Contract Stability

- Does each adapter return the same normalized shape?
- Can downstream modules ignore source-specific selectors or provider fields?
- Are optional fields explicit instead of implicit null behavior?

## Failure Modeling

- Is there a dedicated error for extraction failure?
- Is there a dedicated error for auth failure?
- Is there a dedicated error for quota or rate limit failure?
- Is there a downgrade path when enrichment or routing fails?

## Retry and Timeout

- Are timeouts defined per connector?
- Are retries limited and backoff-based?
- Are non-retryable business errors excluded from retry?

## Evolvability

- Can a new site adapter be added without changing the core pipeline?
- Can a new sink client be added without rewriting extraction logic?
- Are feature flags or capability checks needed for staged rollout?

## Diagnostics

- Can the user tell which stage failed?
- Are raw provider errors captured without exposing secrets?
- Is there enough debug state to reproduce failures locally?
