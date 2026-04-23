# Manifest V3 Architecture Checklist

## Runtime Split

- Is every feature assigned to exactly one primary runtime owner?
- Does any UI surface perform privileged API work that should move to the background?
- Does any content script do more than DOM access and lightweight extraction?

## Lifecycle

- Can the background service worker resume safely after suspension?
- Are long-running operations checkpointed or restartable?
- Is token refresh independent from transient UI state?

## Permissions

- Are permissions reduced to the smallest workable set?
- Are host permissions scoped to actual domains instead of broad wildcards?
- Is any permission requested only because of convenience rather than necessity?

## Security

- Are secrets stored only in extension-private storage?
- Are page-derived strings sanitized before structured output or rendering?
- Are authorization headers used instead of query parameters for secrets?

## Messaging

- Are message types explicit and versionable?
- Are payloads typed and validated at runtime boundaries?
- Is there a timeout or error path for each cross-runtime call?

## Reliability

- Is there a fallback when DOM extraction fails?
- Is there a retry policy for rate-limited external APIs?
- Is there a default path when classification or routing fails?
