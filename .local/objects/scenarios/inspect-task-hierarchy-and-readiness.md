---
id: inspect-task-hierarchy-and-readiness
name: inspect hierarchy
title: Inspect Task Hierarchy And Readiness
description: Bounded project, queue and task hierarchy traversal and tasks_ready start and finish explanations over current source observations.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  project: structree-initial
  partOf: null
  dependsOn: []
  commitment:
    features:
      - project-task-queues
---
# Inspect Task Hierarchy And Readiness

## What the user asks for

"Show me the shape of this work: what is in the queue, what blocks this task, and whether it can start or finish now."

## Current behavior

`tasks_query`, `tasks_tree` and `tasks_ready` scan project, queue and work-item sources in one bounded observation (default ceiling 20000 sources, lowerable with `maxScan`) and report coverage (`complete`, `total`, `issues`) rather than inferring absence from a missing row. Query filters apply before deterministic, page-snapshot pagination; `tasks_tree` returns bounded nodes and typed edges with limits, truncation and integrity findings, and never derives parent status. `tasks_ready` separates start from finish, reports `ready`, `blocked` and `indeterminate` with explicit reasons and honors scheduling, open children, stage and DoD evidence. Read tools do not activate work or execute checks. See [[scenario-acceptance-criteria/task-reads-report-source-observation-coverage|Read coverage]] and [[scenario-acceptance-criteria/advertised-task-tools-match-skill-references|Advertised tools match references]].

## Typed references

- [[features/project-task-queues|Project task queues]]
- [[interfaces/tasks-mcp-tools|Tasks MCP Tools]]
- [[projects/structree-initial|structree-initial]]
