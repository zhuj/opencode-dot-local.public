---
id: tasks-reads-test
name: tasks-reads.test.ts
title: Tasks Reads Test
description: Covers bounded task source observation, deterministic pagination, hierarchy traversal, readiness gates and read bounds.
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
src/subsystems/tasks/__tests__/tasks-reads.test.ts
## What it covers
inventory and query cover more than 10k tasks in one source observation | duplicate identities remain ambiguous even outside maxScan | a ten-thousand-level hierarchy is inspected iteratively with bounded preview | partial queues and unresolved membership never produce a complete inventory | legacy hierarchy links and prerequisites stay visible as incomplete context | query filters precede deterministic pagination; closed tasks excluded from overdue | tree includes ancestors, queue membership and one-hop typed links | mixed hierarchy/prerequisite deadlocks detected without recursive traversal | fallback uses bounded pages and refuses stalled continuation | getTask omits tokens, bounds content and rejects changed revisions | readiness separates scheduling from finish; required skipped stages stay unfinished | finish requires current DoD and prerequisite evidence; an owned claim only holds start | read cancellation and bounds enforced before source inspection
## Verifies
task-reads-report-source-observation-coverage, completion-requires-closed-children-and-supported-dod, typed-relations-distinguish-start-finish-and-informational-gates
## Exercises
task-contract
