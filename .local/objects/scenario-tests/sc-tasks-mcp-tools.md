---
id: sc-tasks-mcp-tools
name: sc tasks mcp tools
title: Tasks MCP Tools
description: Covers the composed tasks subsystem MCP surface, guards, annotations, compatibility routes and bounded reads.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  partOf: null
  dependsOn: []
  relatesTo:
    - acceptance-task-creation-and-checklists
    - acceptance-task-completion-gate
    - acceptance-task-reads-and-skill-contract
  commitsTo:
    - tasks-mcp-tools
---
## Surface
src/subsystems/tasks/mcp.ts and the task subsystem modules it registers; the tasks tools are also exposed through the composed application (`src/subsystems/index.ts`).
## What it covers
eleven advertised convenience tools with read/mutation annotations | strict-read-only registration independent of host route | coincidentally named queue schemas gain no canonical task tools | request boundary rejects server-owned fields, invalid dates and omitted write guards | encoded sources, checksums, bounded hierarchy and explicit evidence gaps share one path | doc-contract checks every advertised tool against the skill reference
## Verifies
task-creation-reuses-canonical-work-item-storage, stage-and-dod-edits-invalidate-stale-evidence, completion-requires-closed-children-and-supported-dod, typed-relations-distinguish-start-finish-and-informational-gates, task-reads-report-source-observation-coverage, advertised-task-tools-match-skill-references
## Exercises
tasks-mcp-tools, task-contract
