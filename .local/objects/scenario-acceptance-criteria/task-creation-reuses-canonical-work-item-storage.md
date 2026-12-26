---
id: task-creation-reuses-canonical-work-item-storage
name: Task Creation Reuses Canonical Work Item Storage
title: Task Creation Reuses Canonical Work Item Storage
description: Task creation stores the task as a canonical work_item with the optional typed task contract and retry-safe receipts, rather than a second store.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: create-and-maintain-tasks-in-a-project-queue
  dependsOn: []
---
## Statement
A queued task is stored as the existing `work_item` with the optional typed `task` extension in the configured work-item source; `tasks_create` requires `requestId`, generates or preserves server-owned `createdAt`/`updatedAt`, never accepts server-owned lifecycle dates as client input, and replaying the same ID and payload returns the original source and receipt. Queue creation (`tasks_queue_create`) registers the `task_queue` object under its project; project ownership is immutable in this version.
## How it is observed
`src/subsystems/tasks/__tests__/task-mutations.test.ts` ("task creation uses canonical work-item storage and stable retry receipts without generated payload dates") exercises creation, receipt replay and payload idempotency against generated fixtures; `src/subsystems/tasks/__tests__/task-mcp.test.ts` ("the default app exposes eleven task tools...") statically inspects registration and `src/subsystems/tasks/__tests__/fixture.ts` builds the harness. `docs/tasks-subsystem.md` (One storage and workflow contract) records the contract. These tests were read and their names cited, not executed in this extraction.
