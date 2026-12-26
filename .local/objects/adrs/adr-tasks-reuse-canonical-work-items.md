---
id: adr-tasks-reuse-canonical-work-items
name: Reuse canonical work items for tasks
title: Reuse Canonical Work Items For Tasks
description: Queued tasks extend the existing work_item with a typed task contract and a registered task_queue object instead of introducing a second tracker, ledger or database.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  commitment:
    scenarios:
      - create-and-maintain-tasks-in-a-project-queue
      - complete-a-task-with-current-supported-evidence
      - inspect-task-hierarchy-and-readiness
  partOf: null
  dependsOn: []
---
## Context

The application needed structured project queues and queued tasks without fragmenting the work model it already had: canonical `work_item` sources, structured progress workflows, checksum-guarded writes, claim fencing and criterion-scoped verification. `docs/tasks-subsystem.md` records the design; the implementation landed in `d694d6f23c49761510b596cc505f2d749e25e9ef` (`feat/tasks-subsystem`).

## Decision

- A queue is a registered `task_queue` object whose `relations.project` names its project. It is not a second kind of work ledger.
- A queued task is the existing `work_item` with an optional typed `task` extension (`version`, immutable `queueId`, `kind`, scheduling dates, revisioned `stages`, `requiresToFinish`, `relatesTo`).
- Definition of done reuses the work item's identified `acceptanceItems` and criterion-scoped verification observations; there is no parallel verification ledger and no new checked flag.
- Application task rules run inside the existing mutation path, so convenience MCP tools, ordinary object writes, structured workflow writes and editor writes share the same guards.
- History, claims, receipts, checksums and evidence stay in the one owning source; SQLite and graphs remain derived views.

## Consequences

- One storage and one concurrency contract cover plain work items, queued tasks and PG file records; existing plain work items need no migration and adding a task extension is not an implicit conversion.
- Completion and readiness gates are honest about evidence they did not run: current support is limited to declared inputs and the observed source revision, and cancellation is never passing support.
- The task contract is explicit typed frontmatter rather than free-form `metadata`, which keeps the schema, the guards and the tools inspectable.
- Queue project membership is immutable in this version; queue-aware plan publication and multi-agent dispatch remain proposals, not implemented behavior.

## Evidence

- `docs/tasks-subsystem.md` (implemented scope, one storage and workflow contract, lifecycle and completion, hierarchy and typed relations)
- `src/subsystems/tasks/contracts.ts`, `src/subsystems/tasks/registry.ts`, `src/subsystems/tasks/guards.ts`
- `src/subsystems/workflows/mutations.ts` (`withWorkflowGuards` routes task creates, updates and deletes through `guardTaskMutation`)
- `src/subsystems/tasks/__tests__/task-mutations.test.ts`, `task-compatibility.test.ts`, `guards.test.ts`, `tasks-reads.test.ts`, `task-mcp.test.ts`, `skill-contract.test.ts`
