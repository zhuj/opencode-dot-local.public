---
id: stage-and-dod-edits-invalidate-stale-evidence
name: Stage And DoD Edits Invalidate Stale Evidence
title: Stage And DoD Edits Invalidate Stale Evidence
description: A changed stage contract resets its status and clears completion evidence; DoD edits preserve criterion identity and invalidate revised wording's prior support.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: create-and-maintain-tasks-in-a-project-queue
  dependsOn: []
---
## Statement
Stage edits keep stable IDs; changing a stage's text or required flag changes its contract, resets status to `pending` and removes the old completion evidence; reordering unchanged IDs preserves the contract; `done` requires evidence for the current revision; `blocked` or `skipped` require a note. DoD edits reuse the identified `acceptanceItems`, preserve criterion identity when appropriate, recompute revision hashes when text changes, and prior observations remain historical rather than supporting revised text. Skipping a required stage does not satisfy the completion gate.
## How it is observed
`src/subsystems/tasks/__tests__/task-mutations.test.ts` ("stage edits keep stable identities and invalidate evidence whenever the stage contract changes"; "DoD edits reuse canonical acceptance and preserve historical observations while invalidating revised wording") asserts the invalidation behavior; the stage revision filter and DoD hash checks live in `src/subsystems/tasks/contracts.ts`. These were read, not executed.
