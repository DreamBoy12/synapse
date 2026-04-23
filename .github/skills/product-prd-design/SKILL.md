---
name: product-prd-design
description: 'Create or refine a PRD, 产品需求文档, feature spec, MVP scope, user journey, user story, JTBD, acceptance criteria, non-functional requirements, success metrics, and launch assumptions. Use for 产品设计、需求梳理、MVP 定义、PRD 补全.'
argument-hint: 'Describe the product idea, target users, problem, constraints, and what stage the product is in'
user-invocable: true
---

# Product PRD Design

## When to Use

- Turn an idea, rough notes, or chat transcript into a usable PRD.
- Refine an existing PRD that is vague, missing edge cases, or weak on acceptance criteria.
- Define MVP scope, success metrics, and non-functional requirements before engineering handoff.
- Align user scenarios, business value, and implementation boundaries.

## What This Skill Produces

- Problem statement and product objective
- Target user segments and primary scenarios
- End-to-end workflow and exceptions
- Functional requirements and non-functional requirements
- Acceptance criteria and launch metrics
- A structured PRD using the [PRD template](./assets/prd-template.md)

## Procedure

1. Clarify the problem and the user.
   - Who has the pain?
   - What current workaround exists?
   - Why solve it now?
2. Define the MVP boundary.
   - In scope for V1
   - Explicitly out of scope
   - Critical assumptions to validate quickly
3. Write the user journey from trigger to success state.
4. Break requirements into modules and flows. Each requirement should answer user value, trigger, system action, and completion signal.
5. Add acceptance criteria that a PM, designer, and engineer can all evaluate.
6. Run the [product checklist](./references/product-checklist.md) before finalizing.

## Guardrails

- Do not mix business wish lists with MVP commitments.
- Every requirement must have a trigger and a success state.
- Non-functional requirements must be measurable.
- Risks and dependencies should be written down, not implied.

## Recommended Output Shape

Use the [PRD template](./assets/prd-template.md) and complete:

1. Background and objective
2. User and scenario
3. Workflow
4. Functional requirements
5. Non-functional requirements
6. Metrics, risks, and rollout assumptions
