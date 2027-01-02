---
id: task-compatibility-test
name: task-compatibility.test.ts
title: Task Compatibility Test
description: "Covers compatibility hosts and legacy routes against managed tasks: deletes, custom schemas, legacy children and plan publication."
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  relatesTo:
    - sc-tasks-mcp-tools
  commitsTo:
    - task-contract
---
## File
src/subsystems/tasks/__tests__/task-compatibility.test.ts
## What it covers
no-mutate canonical hosts retain project delete checksum behavior when the task inventory is empty | no-mutate project deletion fails closed for existing queues or incomplete source coverage | an unrelated custom work_item schema keeps its own claim and task fields when task_queue is registered | compatibility deletes never remove a replacement queued task using an earlier legacy revision | closed task deletion still requires an active queue | legacy progress and generic creates cannot add invisible children to a managed task | legacy hierarchy semantics remain available while new managed IDs cannot inherit hidden legacy children | plan publication rejects a managed owner before creating a manifest or invisible legacy children
## Verifies
completion-requires-closed-children-and-supported-dod, typed-relations-distinguish-start-finish-and-informational-gates
## Exercises
task-contract, task-writes-run-through-shared-guards
