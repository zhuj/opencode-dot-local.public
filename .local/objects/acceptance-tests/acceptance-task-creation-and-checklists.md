---
id: acceptance-task-creation-and-checklists
name: "Acceptance: Task Creation And Checklists"
title: "Acceptance: Task Creation And Checklists"
description: Task creation, stage and DoD revision behavior is implemented, tested and documented.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  commitsTo:
    - task-creation-reuses-canonical-work-item-storage
    - stage-and-dod-edits-invalidate-stale-evidence
---
## Scenario
create-and-maintain-tasks-in-a-project-queue - Create And Maintain Tasks In A Project Queue
## Criteria covered
task-creation-reuses-canonical-work-item-storage, stage-and-dod-edits-invalidate-stale-evidence
## Evidence
src/subsystems/tasks/__tests__/task-mutations.test.ts, src/subsystems/tasks/__tests__/task-mcp.test.ts, src/subsystems/tasks/__tests__/fixture.ts, docs/tasks-subsystem.md
