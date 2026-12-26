---
id: skill-contract-test
name: skill-contract.test.ts
title: Skill Contract Test
description: Checks that every advertised task tool has a dedicated section in the canonical task-management skill reference.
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
src/subsystems/tasks/__tests__/skill-contract.test.ts
## What it covers
every advertised `tasks_*` tool has a dedicated section in its canonical skill reference (`.opencode/skills/task-management/references/mcp-tools.md`)
## Verifies
advertised-task-tools-match-skill-references
## Exercises
tasks-mcp-tools
