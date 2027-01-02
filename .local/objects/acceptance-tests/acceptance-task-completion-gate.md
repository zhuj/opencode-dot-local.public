---
id: acceptance-task-completion-gate
name: "Acceptance: Task Completion Gate"
title: "Acceptance: Task Completion Gate"
description: Task completion gates over current sources, typed relation semantics and queue/project ownership are enforced by the shared guards and tested.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  commitsTo:
    - completion-requires-closed-children-and-supported-dod
    - typed-relations-distinguish-start-finish-and-informational-gates
---
## Scenario
complete-a-task-with-current-supported-evidence - Complete A Task With Current Supported Evidence
## Criteria covered
completion-requires-closed-children-and-supported-dod, typed-relations-distinguish-start-finish-and-informational-gates
## Evidence
src/subsystems/tasks/__tests__/guards.test.ts, src/subsystems/tasks/__tests__/task-compatibility.test.ts, src/subsystems/tasks/__tests__/tasks-reads.test.ts, src/subsystems/tasks/__tests__/task-mutations.test.ts
