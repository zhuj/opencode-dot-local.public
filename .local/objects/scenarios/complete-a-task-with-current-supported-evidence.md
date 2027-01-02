---
id: complete-a-task-with-current-supported-evidence
name: complete with evidence
title: Complete A Task With Current Supported Evidence
description: Completion requires a current nonempty definition of done with supported passing evidence, done required stages, closed children and satisfied start and finish prerequisites.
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
# Complete A Task With Current Supported Evidence

## What the user asks for

"Mark this task done - and show me what supports that."

## Current behavior

`tasks_ready` explains start and finish gates separately; `tasks_transition` enforces them. Completion requires a current, nonretired task in an active queue and current project; no explicit task blockers; every required stage `done` with evidence for its current contract; every child task explicitly completed or cancelled; a nonempty DoD with current passing criterion-scoped support; and every start and finish prerequisite completed with current passing support. `is-blocked-by` gates activation; `requires-to-finish` gates completion; `relates` is informational. Parent status is never derived automatically, and cancellation is not passing support. See [[scenario-acceptance-criteria/completion-requires-closed-children-and-supported-dod|Completion gate]] and [[scenario-acceptance-criteria/typed-relations-distinguish-start-finish-and-informational-gates|Typed relation gates]].

## Typed references

- [[features/project-task-queues|Project task queues]]
- [[contracts/task-writes-run-through-shared-guards|Shared guards]]
- [[projects/structree-initial|structree-initial]]
