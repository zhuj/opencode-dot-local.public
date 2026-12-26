---
id: project-task-queues
name: tasks
title: Project Queues And Workflow-Integrated Tasks
description: Project-owned task queues and queued tasks built on canonical work items, with guarded lifecycle, hierarchy, dependencies, stages and definition of done.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata:
  reviewedHead: d694d6f23c49761510b596cc505f2d749e25e9ef
  fileBindings:
    - root: project
      path: src/subsystems/tasks/index.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/schemas.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/registry.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/contracts.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/mcp.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/reads.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/mutations.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/guards.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/inventory.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/checklists.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/membership.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/requests.ts
      role: implementation
    - root: project
      path: src/subsystems/workflows/readiness.ts
      role: implementation
    - root: project
      path: src/subsystems/workflows/mutations.ts
      role: implementation
    - root: project
      path: src/subsystems/workflows/plans.ts
      role: implementation
    - root: project
      path: docs/tasks-subsystem.md
      role: documentation
    - root: project
      path: .opencode/skills/task-management/SKILL.md
      role: documentation
    - root: project
      path: .opencode/skills/task-management/references/mcp-tools.md
      role: documentation
relations:
  project: structree-initial
  commitment:
    goals:
      - initial-implementation
---
# Project Queues And Workflow-Integrated Tasks

Last refreshed: 2026-11-17 at `d694d6f23c49761510b596cc505f2d749e25e9ef`. Stable identity and original creation timestamp retained.

## Current Behavior

The application registers a sixteenth object family, `task_queue` (directory `task-queues`, a project-owned queue, archiving permitted only when all contained tasks are completed or cancelled). A queued task is the existing `work_item` with an optional typed `task` contract (`version`, immutable `queueId`, `kind`, `deadline`/`scheduledAt`/`startedAt`/`completedAt`, ordered `stages`, `requiresToFinish`, `relatesTo`); plain work items are unchanged. One storage, one workflow engine, one checksum discipline and one claim/fencing protocol serve both; there is no second task database, ledger or journal. The branch advertises eleven `tasks_*` convenience tools plus the generic `task_queue_*` CRUD surface, statically asserted at 146 tools in `src/__tests__/mcp.test.ts` (147 with host ping). See [[features/mcp-tool-surface|MCP Tool Surface]].

Queue membership and queue project membership are immutable. Tasks may carry subtasks (same queue), cross-queue typed dependencies and informational links within the same project. Structural guards reject self links, wrong-project targets, invalid parent membership and cycles in combined parent-completion/start/finish dependencies. Completion requires a nonretired queue in a current project, no explicit blockers, every required stage `done` with evidence for its current contract, every child explicitly completed or cancelled, and a nonempty definition of done with current passing criterion-scoped support. Parent status is never derived automatically. See [[adrs/adr-tasks-reuse-canonical-work-items|Reuse Canonical Work Items]] and [[contracts/task-writes-run-through-shared-guards|Task Writes Run Through The Shared Guards]].

The implementation under `src/subsystems/tasks` is composed as a fifth core subsystem in `src/subsystems/index.ts`. The doc-contract test checks every advertised `tasks_*` tool against the task-management skill reference. This feature is static source and test evidence, not a fresh live transport test.

## Typed References

- [[projects/structree-initial|structree-initial]]
- [[project-goals/initial-implementation|initial-implementation]]
- [[scenarios/create-and-maintain-tasks-in-a-project-queue|Create And Maintain]]
- [[scenarios/complete-a-task-with-current-supported-evidence|Complete With Supported Evidence]]
- [[scenarios/inspect-task-hierarchy-and-readiness|Inspect Hierarchy And Readiness]]

## Source Evidence

- implementation: `src/subsystems/tasks/mcp.ts` and the modules it registers
- implementation: `src/subsystems/workflows/readiness.ts` and `src/subsystems/workflows/mutations.ts` (shared gates and guards)
- documentation: `docs/tasks-subsystem.md`
- documentation: `.opencode/skills/task-management/SKILL.md` and `references/mcp-tools.md`
