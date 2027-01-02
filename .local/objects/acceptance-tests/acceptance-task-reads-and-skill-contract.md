---
id: acceptance-task-reads-and-skill-contract
name: "Acceptance: Task Reads And Skill Contract"
title: "Acceptance: Task Reads And Skill Contract"
description: Bounded task reads report source observation coverage, and the advertised tool set matches the canonical task-management skill reference.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  commitsTo:
    - task-reads-report-source-observation-coverage
    - advertised-task-tools-match-skill-references
---
## Scenario
inspect-task-hierarchy-and-readiness - Inspect Task Hierarchy And Readiness
## Criteria covered
task-reads-report-source-observation-coverage, advertised-task-tools-match-skill-references
## Evidence
src/subsystems/tasks/__tests__/tasks-reads.test.ts, src/subsystems/tasks/__tests__/skill-contract.test.ts, src/subsystems/tasks/__tests__/task-mcp.test.ts
