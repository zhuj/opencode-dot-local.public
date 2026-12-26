---
id: task-mcp-test
name: task-mcp.test.ts
title: Task MCP Test
description: "Covers the composed tasks MCP surface: registration, annotations, request boundaries, encoded sources and strict-read-only hosts."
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
src/subsystems/tasks/__tests__/task-mcp.test.ts
## What it covers
the default app exposes eleven task tools with explicit mutation guards and precise read annotations | MCP task creation and reads share encoded sources, checksum, bounded hierarchy and explicit evidence gaps | task MCP requests reject invalid dates, omitted write guards and attempted server-owned fields before writing | task adapters enforce strict-read-only tool registration even when registered independently | a coincidentally named queue schema does not gain canonical task tools
## Verifies
task-creation-reuses-canonical-work-item-storage, advertised-task-tools-match-skill-references
## Exercises
tasks-mcp-tools, task-contract
