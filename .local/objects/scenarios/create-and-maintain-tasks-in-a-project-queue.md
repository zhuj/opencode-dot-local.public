---
id: create-and-maintain-tasks-in-a-project-queue
name: create and maintain
title: Create And Maintain Tasks In A Project Queue
description: Create a project-owned queue and queued tasks, and revise metadata, stages and definition of done with request-safe retries and checksum-guarded writes.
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
# Create And Maintain Tasks In A Project Queue

## What the user asks for

"Open a queue under this project and track this work as tasks, with a checklist and a definition of done, and revise it as we learn more."

## Current behavior

Queue creation requires an existing project; project ownership is immutable and archiving requires every contained task completed or cancelled. Task creation reuses canonical `work_item` storage with an optional typed `task` extension, retry-safe `requestId` idempotent receipts and server-owned timestamps. Stage edits keep stable IDs; a changed stage contract resets its status to pending and clears prior completion evidence. DoD edits reuse the existing identified `acceptanceItems`, preserve criterion identity and recompute revision hashes when text changes; prior observations remain historical. See [[scenario-acceptance-criteria/task-creation-reuses-canonical-work-item-storage|Task creation]] and [[scenario-acceptance-criteria/stage-and-dod-edits-invalidate-stale-evidence|Stage and DoD revisions]].

## Typed references

- [[features/project-task-queues|Project task queues]]
- [[projects/structree-initial|structree-initial]]
