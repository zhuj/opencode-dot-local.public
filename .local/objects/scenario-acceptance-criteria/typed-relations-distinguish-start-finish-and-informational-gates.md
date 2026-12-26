---
id: typed-relations-distinguish-start-finish-and-informational-gates
name: Typed Relations Distinguish Start, Finish And Informational Gates
title: Typed Relations Distinguish Start, Finish And Informational Gates
description: is-blocked-by gates activation, requires-to-finish gates completion and relates is informational; scope and cycles are enforced.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: complete-a-task-with-current-supported-evidence
  dependsOn:
    - completion-requires-closed-children-and-supported-dod
---
## Statement
A's `relations.dependsOn` (`is-blocked-by`) must be completed and currently supported before A activates or finishes; A's `task.requiresToFinish` must be completed and currently supported before A finishes; A's `task.relatesTo` is informational and gates nothing. Typed targets must be existing tasks in the same project; cross-queue dependencies within a project are allowed; self links, wrong-project targets, invalid parent membership and cycles in combined parent-completion/start/finish dependencies are rejected. A parent and child must share a queue; existing plain work-item children of queued tasks are reported as legacy children with incomplete coverage. Cancellation is not verified completion, so it does not satisfy a dependency's gate.
## How it is observed
`src/subsystems/tasks/__tests__/task-mutations.test.ts` ("typed task relations preserve distinct start, finish and informational semantics"), `src/subsystems/tasks/__tests__/guards.test.ts` ("task graph permits cross-queue project links but rejects scope errors and mixed completion deadlocks") and `src/subsystems/tasks/__tests__/tasks-reads.test.ts` ("inventory detects mixed hierarchy/prerequisite deadlocks without recursive traversal") assert the rules; `src/subsystems/tasks/inventory.ts` and `src/subsystems/tasks/guards.ts` (`assertAcyclic`) implement them. These were read, not executed.
