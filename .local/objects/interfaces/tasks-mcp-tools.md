---
id: tasks-mcp-tools
name: TASKS MCP TOOLS
title: Tasks MCP Tools
description: Eleven convenience tasks_* tools plus the generated task_queue CRUD surface, composed over the shared workflow guards and verification engine.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn:
    - mcp-object-crud-tools
  usedBy:
    - task-writes-run-through-shared-guards
  commitsTo:
    - adr-tasks-reuse-canonical-work-items
---
## Surface

`src/subsystems/tasks/mcp.ts` - `registerTasksTools`, composed as the `tasks` subsystem in `src/subsystems/index.ts`. The convenience tools are `tasks_queue_create`, `tasks_queue_update`, `tasks_create`, `tasks_get`, `tasks_query`, `tasks_tree`, `tasks_ready`, `tasks_update`, `tasks_transition`, `tasks_checklist` and `tasks_relation`; the generated per-type surface adds `task_queue_get` and `task_queue_list` (create/update/delete are guarded against bypassing the queue rules).

## Behavior

Read tools (`tasks_get`, `tasks_query`, `tasks_tree`, `tasks_ready`) report source-observation coverage and never activate work or run checks. Mutations require `requestId`; existing-source changes also require the current `expectedChecksum`, a change `note` and, where applicable, the current workflow `claimToken`. Responses keep the `{ receipt, result }` protocol. Task writes reject server-owned fields (`startedAt`, `completedAt`, revision hashes) at the request boundary.

## Guarantees

- Registered only when progress, `task_queue` and the canonical project definition are all available; a coincidentally named queue schema does not gain canonical task tools (`isTasksAvailable`).
- Strict-read-only hosts see read-only registration even when the tasks tools are registered independently.
- Replaying the same ID and payload returns the original receipt; a changed payload is an idempotency conflict.
- The advertised tool set is statically asserted in `src/__tests__/mcp.test.ts` (146 tools, 147 with host ping); the doc-contract test checks each advertised `tasks_*` tool against the task-management skill reference.
