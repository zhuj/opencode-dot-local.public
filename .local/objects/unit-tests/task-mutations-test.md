---
id: task-mutations-test
name: task-mutations.test.ts
title: Task Mutations Test
description: Covers task creation receipts, metadata revisions, stage/DoD checklist edits, typed relations, claims and queue lifecycle.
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
src/subsystems/tasks/__tests__/task-mutations.test.ts
## What it covers
task creation uses canonical work-item storage and stable retry receipts without generated payload dates | task revisions preserve omitted content and always enforce checksums, even in compatibility mode | stage edits keep stable identities and invalidate evidence whenever the stage contract changes | DoD edits reuse canonical acceptance and preserve historical observations while invalidating revised wording | typed task relations preserve distinct start, finish and informational semantics | workflow claims fence task mutations; transitions use server dates with retry-safe checkpoints | queue updates preserve project ownership and enforce optimistic concurrency in compatibility mode
## Verifies
task-creation-reuses-canonical-work-item-storage, stage-and-dod-edits-invalidate-stale-evidence, typed-relations-distinguish-start-finish-and-informational-gates
## Exercises
task-contract
