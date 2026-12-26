---
id: advertised-task-tools-match-skill-references
name: Advertised Task Tools Match Skill References
title: Advertised Task Tools Match Skill References
description: Every advertised tasks_* tool has a dedicated section in the task-management skill reference, and registrations carry precise read/mutation annotations.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: inspect-task-hierarchy-and-readiness
  dependsOn: []
---
## Statement
Every advertised `tasks_*` tool has a dedicated section in the canonical task-management skill reference (`.opencode/skills/task-management/references/mcp-tools.md`), checked by a runtime doc-contract test rather than by manual review alone. Read tools are registered with `readOnlyHint: true`; mutations carry destructive hints; strict-read-only hosts see read-only registration even when the tasks tools are registered independently; a coincidentally named queue schema without the canonical definition does not gain canonical task tools.
## How it is observed
`src/subsystems/tasks/__tests__/skill-contract.test.ts` ("every advertised task tool has a dedicated section in its canonical skill reference"), `src/subsystems/tasks/__tests__/task-mcp.test.ts` ("the default app exposes eleven task tools with explicit mutation guards and precise read annotations", "strict-read-only tool registration even when registered independently", "a coincidentally named queue schema does not gain canonical task tools") assert the contract; `docs/tasks-subsystem.md` (Maintenance and verification) records the gate. These were read, not executed.
