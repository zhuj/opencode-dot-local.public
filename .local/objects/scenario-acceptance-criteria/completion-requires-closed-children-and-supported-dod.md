---
id: completion-requires-closed-children-and-supported-dod
name: Completion Requires Closed Children And Supported DoD
title: Completion Requires Closed Children And Supported DoD
description: Task completion requires current supported DoD, done required stages, explicitly closed children and satisfied prerequisites, with server-owned dates.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: complete-a-task-with-current-supported-evidence
  dependsOn: []
---
## Statement
Completion requires all of the following: a current, nonretired task in an active queue and current project; no explicit task blockers; every required stage `done` with evidence for its current contract revision; every child task explicitly completed or cancelled; a nonempty DoD with current passing criterion-scoped support; and every start and finish prerequisite completed with current passing support. Dates (`startedAt`, `completedAt`) are server-maintained, cleared when no longer completed, and preserved on reopen (completion re-opening clears `completedAt` while retaining the first start). Parent status is never derived from children. Completion does not establish user acceptance or independently prove an external check ran.
## How it is observed
`src/subsystems/tasks/__tests__/guards.test.ts` ("completion requires current DoD, stages, children and finish dependencies while dates remain server-owned"; "completion cannot bypass a reopened transitive start prerequisite") and `src/subsystems/tasks/__tests__/tasks-reads.test.ts` ("finish requires current DoD and prerequisite evidence while an owned claim only holds start"; "readiness separates scheduling from finish, and required skipped stages remain unfinished") assert the gate behavior; `src/subsystems/tasks/guards.ts` (`completionContract`) enforces it over current sources. These tests were read, not executed.
