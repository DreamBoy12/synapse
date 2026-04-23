---
name: browser-extension-integration-design
description: 'Design integration-heavy browser extension modules for scraping, adapter factory, site parser, API client, sync pipeline, provider abstraction, retry, rate limit, and graceful degradation. Use for multi-site插件、内容采集插件、AI 工作流插件、第三方平台同步设计.'
argument-hint: 'Describe the websites, providers, payload formats, and failure conditions you need to support'
user-invocable: true
---

# Browser Extension Integration Design

## When to Use

- A browser extension must support multiple sites, providers, or document formats.
- The product needs adapter factories, strategy patterns, or provider abstraction.
- You are designing a scrape-transform-route-sync pipeline.
- You need a stable connector model for rate limits, provider errors, or DOM drift.

## What This Skill Produces

- Integration map across sources, transforms, and sinks
- Adapter or provider interface definitions
- Normalized data model between modules
- Retry, timeout, and degradation rules
- Initial connector design using the [integration template](./assets/integration-template.md)

## Procedure

1. Inventory all sources, transforms, and sinks.
   - Source examples: generic web page, ChatGPT page, DeepSeek page, local file.
   - Transform examples: HTML to Markdown, summary generation, classification.
   - Sink examples: Feishu, Notion, local export, webhook.
2. Normalize the pipeline into contracts.
   - Extraction result
   - Enriched document
   - Routing decision
   - Final persistence payload
3. Choose one abstraction pattern.
   - Factory when selecting one implementation from URL, provider, or content type.
   - Strategy when behavior changes by mode or policy.
   - Client wrapper when stabilizing an external API surface.
4. Define ownership boundaries.
   - Site-specific DOM parsing belongs in adapters.
   - Shared transformation belongs in a library module.
   - External API auth, retry, and quota handling belong in dedicated clients.
5. Model degradation explicitly using the [connector checklist](./references/connector-checklist.md).
6. Ensure every stage can produce either a success payload or a downgrade payload. Avoid ambiguous partial states.

## Guardrails

- Keep adapter outputs normalized so downstream modules do not care about source-specific DOM details.
- Do not leak provider-specific response shapes into unrelated layers.
- Separate transient transport errors from semantic business failures.
- Prefer append-only event or status progression over silent mutation in long flows.

## Recommended Output Shape

Use the [integration template](./assets/integration-template.md) and complete:

1. Pipeline overview
2. Contract definitions
3. Adapter and client interfaces
4. Error taxonomy
5. Retry and fallback rules
6. Observability hooks
