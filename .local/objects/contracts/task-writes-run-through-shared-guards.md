---
id: task-writes-run-through-shared-guards
name: Task Writes Run Through The Shared Guards
title: Task Writes Run Through The Shared Guards
description: Task convenience tools, generic object writes, structured workflow writes and editor writes share the same queue/task guards and completion rules.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  commitsTo:
    - adr-tasks-reuse-canonical-work-items
---
## Rule

Application task rules run inside the shared mutation path, not only inside the convenience tools. `withWorkflowGuards` in `src/subsystems/workflows/mutations.ts` routes creates, updates and deletes of `task_queue`, task-bearing `work_item` and (for deletion) project sources through `guardTaskMutation`; no registration order or host profile can bypass queue ownership, completion gates, mixed-hierarchy guards or server-owned dates. A task-specific tool is a useful intent API, not the only place where the rules are enforced.

## Evidence

`src/subsystems/tasks/guards.ts` (`guardTaskMutation`, `validateStructure`, `assertAcyclic`, `completionContract`) is wired into `src/subsystems/workflows/mutations.ts` for create, update and delete; `src/subsystems/tasks/__tests__/guards.test.ts` and `task-compatibility.test.ts` cover generic, durable object, editor and compatibility-host routes; `docs/tasks-subsystem.md` (Integrity, concurrency and observations) records the contract.

## Why it matters

If the guards lived only in the convenience tools, ordinary object writes and editor saves could remove task ownership, bypass completion or create invisible legacy children under managed tasks. Current behavior preserves those invariants across every participating write path, and structural observations stay diagnostics rather than evidence.
