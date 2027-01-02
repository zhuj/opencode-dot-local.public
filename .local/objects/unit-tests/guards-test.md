---
id: guards-test
name: guards.test.ts
title: Guards Test
description: "Covers the shared task guards: ownership, completion rules, graph integrity, scheduling and compatibility-route bypass prevention."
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
src/subsystems/tasks/__tests__/guards.test.ts
## What it covers
generic, durable object and editor writes cannot remove task ownership or bypass completion | task graph permits cross-queue project links but rejects scope errors and mixed completion deadlocks | archives and deletes preserve project, queue and task ownership without orphaning references | completion requires current DoD, stages, children and finish dependencies while dates remain server-owned | scheduled tasks cannot be claimed or activated through workflow compatibility routes | completion cannot bypass a reopened transitive start prerequisite
## Verifies
completion-requires-closed-children-and-supported-dod, typed-relations-distinguish-start-finish-and-informational-gates
## Exercises
task-contract, task-writes-run-through-shared-guards
