---
id: task-contract
name: Task Contract
title: Task Contract
description: The typed task extension composed into work_item plus the registered task_queue object and its immutable project ownership relation.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  usedBy:
    - task-writes-run-through-shared-guards
  usedIn:
    - tasks-mcp-tools
  commitsTo:
    - adr-tasks-reuse-canonical-work-items
---
## Fields

- Base for `work_item`: shared base fields; a queued task is stored in the configured work-item source directory.
- Typed extension `work_item.task`: `version` (currently `1`), immutable `queueId`, `kind` (`task`, `epic`, `feature`, `story`, `bug`, `issue`, `improvement`, `chore`, `spike`), `deadline`, `scheduledAt`, server-maintained `startedAt`/`completedAt`, ordered `stages` (at most 100, stable IDs, revision hashes, `pending`/`active`/`blocked`/`review`/`done`/`skipped`), `requiresToFinish` and `relatesTo` (task ID lists, at most 100 each, unique, informational edges ungated).
- `task_queue` object: `status` (`active` | `archived`), `relations.project` naming its owning project, a registered `task-queues` directory; archiving requires all contained tasks to be completed or cancelled.
- Base `createdAt`/`updatedAt` remain the shared object timestamps; the task tools generate them.

## Lifecycle

Creation starts in `planned`; statuses are `planned`, `active`, `paused`, `blocked`, `completed`, `cancelled`. Server-managed completion timestamps clear when a task is no longer completed; cancellation is explicit and is not evidence. Reopen a closed parent before changing its children or checklist contract.

## Usage

Served by the generic object facade and the `tasks_*` convenience tools; plain work items without the extension remain ordinary structured progress. Stored as Markdown under the configured work-item and `task-queues` roots; SQLite and graphs are derived views.
