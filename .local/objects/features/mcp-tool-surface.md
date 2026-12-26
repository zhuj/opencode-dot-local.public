---
id: mcp-tool-surface
name: mcp tools
title: Mcp Tool Surface
description: Exposes registry-generated typed CRUD and shared discovery/search/relations, with application-only materialization, doctor and repair adapters.
createdAt: 2026-10-20T17:40:26.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata:
  reviewedHead: d694d6f23c49761510b596cc505f2d749e25e9ef
  fileBindings:
    - root: project
      path: src/lib/mcp.ts
      role: implementation
    - root: project
      path: src/materialization-server.ts
      role: implementation
    - root: project
      path: src/subsystems/index.ts
      role: implementation
    - root: project
      path: src/subsystems/tasks/mcp.ts
      role: implementation
    - root: project
      path: docs/tasks-subsystem.md
      role: documentation
    - root: project
      path: docs/recovery.md
      role: documentation
relations:
  project: structree-initial
  commitment:
    goals:
      - initial-implementation
---
# Mcp Tool Surface

Last refreshed: 2026-11-17 at `d694d6f23c49761510b596cc505f2d749e25e9ef` (`feat/tasks-subsystem`). Stable identity and original creation timestamp retained.

## Current Behavior

The generic library surface registers five CRUD/list tools per registered type plus the shared `objects_definitions`, `objects_search`, `objects_relations`, `objects_resync` and `objects_status`. The application composes sixteen registered types: thirteen project-intent types, `memory`, `work_item` and the new `task_queue` (directory `task-queues`), contributing 80 generic tools plus the 5 shared, for 85. The composed application advertised 130 tools before the tasks subsystem and 146 with it (147 with host ping), statically asserted by `src/__tests__/mcp.test.ts`; an earlier profile reported 96 in stdio smoke. These are statically inspected registration counts, not a fresh live transport test. Host-selected paths bound adapters; extra application tools are not installed automatically into generic library servers. See [[features/explicit-source-repair|Explicit source repair]], [[features/bounded-read-only-diagnosis|Doctor]] and [[features/project-task-queues|Project task queues]].

## Typed References

- [[projects/structree-initial|structree-initial]]
- [[project-goals/initial-implementation|initial-implementation]]
- [[interfaces/tasks-mcp-tools|Tasks MCP Tools]]

## Source Evidence

- implementation: `src/lib/mcp.ts`
- implementation: `src/materialization-server.ts`
- implementation: `src/subsystems/index.ts` and `src/subsystems/tasks/mcp.ts`
- documentation: `docs/recovery.md`
- documentation: `docs/tasks-subsystem.md`

This refresh uses static source evidence; no tests, runtime recovery or model operations were run. Historical decision rationale is not newly invented or retroactively approved.
