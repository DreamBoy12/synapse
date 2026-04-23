---
name: product-spec-breakdown
description: 'Break a PRD or feature idea into MVP scope, epics, modules, user stories, acceptance criteria, backlog, milestones, delivery plan, and engineering handoff notes. Use for 产品拆解、功能分层、迭代规划、研发排期、需求到开发任务映射.'
argument-hint: 'Provide the PRD, feature scope, team size, release target, and delivery constraints'
user-invocable: true
---

# Product Spec Breakdown

## When to Use

- Convert a PRD into a delivery-ready feature breakdown.
- Define MVP versus later iterations for roadmap or sprint planning.
- Prepare product and engineering handoff artifacts.
- Identify milestones, dependency order, and risky work packages.

## What This Skill Produces

- Epic and module decomposition
- Story or task grouping by delivery slice
- Acceptance criteria per slice
- Milestone plan and dependency order
- Engineering handoff notes using the [breakdown template](./assets/feature-breakdown-template.md)

## Procedure

1. Extract the outcome, not just the feature list.
2. Split scope into user-visible slices that can be validated independently.
3. Group slices into epics or modules.
4. For each slice, define:
   - Trigger and entry condition
   - Core system behavior
   - Edge cases
   - Acceptance criteria
   - Dependencies
5. Sequence work by risk and unblock order, not by document order.
6. Run the [breakdown checklist](./references/breakdown-checklist.md) to remove ambiguous items.

## Guardrails

- Avoid giant epics that hide delivery risk.
- Prefer thin vertical slices over broad horizontal phases.
- Separate product requirements from implementation speculation.
- Mark unknowns early so architecture and design can resolve them before build.

## Recommended Output Shape

Use the [breakdown template](./assets/feature-breakdown-template.md) and complete:

1. Outcome and release goal
2. MVP slices
3. Epic map
4. Acceptance criteria by slice
5. Dependencies and milestones
6. Open questions for engineering or design
