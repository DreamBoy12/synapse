---
name: browser-extension-architecture
description: 'Design browser extension architecture for Chrome extension, Edge extension, Manifest V3, MV3, 插件架构, popup, options, content script, background service worker, permissions, storage, messaging, security, sync flows. Use when defining or reviewing extension system boundaries and technical方案.'
argument-hint: 'Describe the extension goal, target browsers, integrations, runtime constraints, and security requirements'
user-invocable: true
---

# Browser Extension Architecture

## When to Use

- Design a new Chrome or Edge extension from scratch.
- Review a Manifest V3 architecture before implementation.
- Translate a PRD into popup, options, content script, background, offscreen, and integration responsibilities.
- Reduce architectural risk around permissions, CSP, storage, and cross-origin API calls.

## What This Skill Produces

- Runtime responsibility matrix
- End-to-end sequence flow
- Permission and host permission table
- Storage schema and message contract outline
- Risk list with downgrade and fallback strategies
- Initial module and folder layout using the [architecture template](./assets/extension-architecture-template.md)

## Procedure

1. Restate the product goal in one sentence and list the primary user trigger.
2. Classify each feature by runtime boundary.
   - Popup or side panel: quick actions and transient UI.
   - Options page: long-lived configuration and diagnostics.
   - Content script: page DOM read or lightweight DOM mutation.
   - Background service worker: privileged network requests, orchestration, retry, auth, queueing.
   - Offscreen document or native integration: only if MV3 lifecycle or media constraints require it.
3. Build one primary sequence from user trigger to saved result. Mark where DOM access, storage writes, external API calls, and error recovery happen.
4. Define the technical contracts.
   - Message types between UI, background, and content script.
   - Storage keys, secret handling, cache lifetime, and invalidation.
   - Permission set and why each permission is needed.
   - Failure modes and which layer owns recovery.
5. Minimize privileged code. Keep content scripts focused on extraction and background focused on orchestration.
6. Run the [MV3 checklist](./references/mv3-checklist.md) before finalizing the design.

## Guardrails

- Use the minimum possible permissions and host permissions.
- Assume the background service worker can be suspended at any time.
- Never let page scripts directly read extension secrets.
- Keep external API credentials out of synced storage unless the user explicitly accepts that risk.
- Prefer small, typed message contracts over ad hoc object passing.

## Recommended Output Shape

Use the [architecture template](./assets/extension-architecture-template.md) and fill sections in this order:

1. Problem and constraints
2. Runtime split
3. Core sequence
4. Data contracts
5. Permissions and security
6. Failure and fallback
7. Delivery risks
