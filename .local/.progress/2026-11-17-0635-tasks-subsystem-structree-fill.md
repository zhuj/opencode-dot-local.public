---
id: PG-2026-11-17-0635-tasks-subsystem-structree-fill-10caa61c-025b-4080-b859-d471c796a4a3
title: "Inspect tasks-subsystem branch and fill/sync structrees"
stub: tasks-subsystem-structree-fill
created: 2026-11-17-0635
updated: 2026-11-17T06:40:00.000Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - structree
  - tasks
  - documentation
related: []
---

# Inspect tasks-subsystem branch and fill/sync structrees

> **One-liner:** Reviewed `feat/tasks-subsystem` (d694d6f), added the missing structree graph for the new tasks subsystem, refreshed the stale live objects, and saved this record in dot-local.

## 1. Overview

**Problem / Motivation:** The branch `feat/tasks-subsystem` implements the project-queues-and-tasks subsystem (`docs/tasks-subsystem.md`), but the structured vault had no objects describing it, and three live objects made claims the branch invalidates (tool counts, registered family count, reviewed head).

**Approach:** Inspect the branch diff against `main`, derive the vault graph from source and tests (no invented behavior), create the missing objects directly as Markdown under `.local/.structree`, fold them into the index with `objects_resync`, verify with `objects_validate` plus an independent relation/wikilink audit, and save this record as file progress.

**Expected Outcome:** The vault describes the tasks subsystem with a traceable chain (project → goal → feature → scenarios → criteria → tests, plus ADR, contract, interface and entity), stale live claims are refreshed, historical records are untouched, and dot-local carries a resume-free record of the work.

## 2. Context & Background

- Branch: `feat/tasks-subsystem`, HEAD `d694d6f23c49761510b596cc505f2d749e25e9ef`, tracking `origin/feat/tasks-subsystem`. Base `main` = `32f75a97171eb274a05dabd223afa91ec88e9755`. One commit ahead of `main`. Working tree has an untracked `improvements.md` (tool-exercise findings, unrelated; left untouched).
- `.local/` is gitignored; the vault is local state, nothing to commit.
- The connected dot-local MCP server predates the branch: it advertises 15 registered types (no `task_queue`) and no `tasks_*` tools. New objects therefore use the 15 existing families; the index was refreshed with `objects_resync` after the edits.
- Baseline before edits: `objects_validate` reported 445 objects, `valid: true`, 0 diagnostics.

## 3. Goals & Objectives

- [x] Inspect the branch changes (diff, docs, tests, skill references, README, tool counts).
- [x] Fill the structree vault with objects for the tasks subsystem.
- [x] Sync stale live objects to the branch state.
- [x] Rebuild/verify the derived index and relation integrity.
- [x] Save the outcome in dot-local.

## 4. Acceptance Criteria

- [x] AC1: Branch inspection recorded. Diff `main...feat/tasks-subsystem`: 56 files, +6834/-57. Highlights: new `src/subsystems/tasks/` subsystem (registry, schemas, contracts, inventory, membership, reads, mutations, guards, checklists, mcp, requests, index), new `tasksSubsystem` composed in `src/subsystems/index.ts` (fifth core subsystem), `workflows/readiness.ts`, `workflows/mutations.ts` (`withWorkflowGuards` routes task create/update/delete through `guardTaskMutation`), `workflows/plans.ts` (`TASK_QUEUED_PLAN_UNSUPPORTED`), `workflow-capabilities.ts`, `workflow-profiles.ts`, `progress/schemas.ts`, 6 new test files + export-surface updates, `docs/tasks-subsystem.md`, `.opencode/skills/task-management/`, README, `object-model.md` (sixteen registered types), and `src/__tests__/mcp.test.ts` (130→146 tools, 131→147 with host ping).
- [x] AC2: 24 new structree objects created across ten families: feature `project-task-queues`; ADR `adr-tasks-reuse-canonical-work-items`; entity `task-contract`; interface `tasks-mcp-tools`; contract `task-writes-run-through-shared-guards`; scenarios `create-and-maintain-tasks-in-a-project-queue`, `complete-a-task-with-current-supported-evidence`, `inspect-task-hierarchy-and-readiness`; criteria `task-creation-reuses-canonical-work-item-storage`, `stage-and-dod-edits-invalidate-stale-evidence`, `completion-requires-closed-children-and-supported-dod`, `typed-relations-distinguish-start-finish-and-informational-gates`, `task-reads-report-source-observation-coverage`, `advertised-task-tools-match-skill-references`; acceptance tests `acceptance-task-creation-and-checklists`, `acceptance-task-completion-gate`, `acceptance-task-reads-and-skill-contract`; scenario test `sc-tasks-mcp-tools`; unit tests `tasks-reads-test`, `task-mutations-test`, `guards-test`, `task-compatibility-test`, `task-mcp-test`, `skill-contract-test`.
- [x] AC3: Three live objects refreshed to the branch head: `features/mcp-tool-surface.md` (sixteen registered types, 85 generic tools + 5 shared; composed application 146 tools / 147 with host ping per `src/__tests__/mcp.test.ts`), `interfaces/core-object-registry.md` (sixteen frozen definitions; `src/registry.ts` re-exports from `src/subsystems/index.ts`), `projects/structree-initial.md` (sixteen families; head/`branch`/`reviewedAt` updated to the branch). Historical, point-in-time records (ADRs, sweep notes, `project-goals/initial-implementation.md` scope list) were intentionally not rewritten.
- [x] AC4: Index and integrity verified: `objects_resync` scanned 469, reported 0 issues (generation 2930); `objects_validate` reports 469 objects, `valid: true`, 0 diagnostics; an independent script audit checked 83 relation references and body wikilinks in the 27 touched files — all resolve on disk; `objects_search` (fulltext), `objects_relations` and `objects_trace` (mode `both`, depth 2) resolve the new feature and return its graph.
- [x] AC5: Three YAML frontmatter errors in new unit-test files (unquoted plain scalars containing colon-space) were found by `objects_resync` and fixed; frontmatter of all 27 touched files parses cleanly.
- [x] AC6: This record saved in `.local/.progress/` and the PG index updated.

## 5. Scope

**In scope:** branch inspection; the vault fill and sync under `.local/.structree`; derived-index refresh; this PG record and index update.

**Out of scope / not done:** running the test suite or any runtime gate; rebuilding/restarting the MCP server (it predates the branch; a reload is required before `tasks_*` tools are callable); registering a `task_queue` vault family (the live server has 15 registered types; the vault never stores queue instances); committing or pushing; editing accepted goal/requirements objects; memory-record promotion; changes to `improvements.md`.

## 6. Plan & Phases

1. Inspect branch diff and docs. 2. Write vault objects from source/test evidence. 3. Fix YAML flagged by resync. 4. Sync stale objects. 5. Resync, validate, audit relations. 6. Save PG record.

## 7. Detailed Checklist

- [x] Diff `main...feat/tasks-subsystem` reviewed (56 files, +6834/-57); tool-count claim verified against `src/__tests__/mcp.test.ts`.
- [x] 24 new objects written with source-cited statements.
- [x] 3 YAML-frontmatter defects fixed; all 27 touched frontmatters parse.
- [x] `objects_resync` clean (469 scanned, 0 issues); `objects_validate` valid.
- [x] Relation/wikilink audit clean (83 refs); MCP search/relations/trace confirmed.
- [x] PG index updated.

## 8. Blockers & Risks

No blockers. Material risk to note: the connected dot-local server predates the branch, so any live `tasks_*` behavior shown by an older build is not evidence about this branch; all branch claims here rest on static source/test inspection, and no tests were executed in this session.

## 9. Decisions Log

- Vault objects were written directly as Markdown (the server lacks the branch's types, but all 15 existing families are unaffected); `objects_resync` then folded them into the index. Alternative (MCP `*_create`) was rejected as unnecessary ceremony for existing types and would not reduce validation scope; `objects_validate` remained the acceptance gate.
- Criteria text is cited to tests by name and file; no test was run. Assertions are labeled as read-not-executed in each criterion.
- `mcp-tool-surface.md` reports the branch-static counts (130→146 / 131→147) rather than the older 65/71 claims, which were stale before the branch.
- Stale "twelve registered families" claims were synced only in live objects (`core-object-registry`, `structree-initial`, `mcp-tool-surface`); historical claims in ADRs, sweeps, memory and the accepted goal statement were preserved as point-in-time records.
- PG file (not a structured work item) owns this record: the file progress store is this repo's default for scoped work, the prior vault fill used the same pattern, and no structured work item covers this outcome.
- `.local/.progress/index.md` completed table kept at ten rows; oldest entry dropped per its own note.

## 10. Environment & Setup

Linux, Bun repository (`bun` toolchain not invoked), no network, no model downloads, no external calls. Connected server: dot-local host, 15 registered types, `ordinary-capture`-compatible profile reported as `compatibility` by `structree_capabilities` (deprecated alias). Tools used: `shell`, `codegraph`, `execute` (Code Mode) with `tools["dot-local"]`.

## 11. Progress Log

### 20261117-0635 — Started

**Done:** Branch inspected (one commit `d694d6f` ahead of `main`); diff stat read; tasks subsystem docs, registry, contracts, schemas, workflows readiness/mutations and MCP tool registration inspected; existing vault layout and object formats sampled; baseline `objects_validate` = 445 objects, valid.

**Verification:** Static inspection only; no tests run.

### 20261117-0640 — Fill and sync complete

**Done:** 24 objects created; 3 live objects refreshed; YAML defects fixed; index refreshed; relation audit and read-only MCP checks pass; this record saved.

**Verification:** `objects_resync` → `scanned: 469, indexed: 0, unchanged: 469, deleted: 0, issues: []` (generation 2930). `objects_validate` → `counts: { scanned: 469, complete: 469, partial: 0, errors: 0 }`, `valid: true`. Relation/wikilink audit → 83 refs resolve. `objects_search(fulltext, "project task queues tasks_*")` returns the new feature; `objects_relations(feature project-task-queues, depth 1)` and `objects_trace(both, depth 2)` return the new graph.

**Next:** Rebuild/reload the dot-local MCP server before relying on `tasks_*` tools live; optionally run `bun run check` or the focused tasks test files as a runtime gate if the user authorizes it.

## 12. Report

Branch `feat/tasks-subsystem` (`d694d6f`, 56 files, +6834/-57) implements a fifth core subsystem: project-owned `task_queue` objects (registered `task-queues` directory, project ownership immutable, archive-only-when-closed) and queued tasks as the existing `work_item` with an optional typed `task` extension; one storage, guards and workflow engine; eleven `tasks_*` tools plus generic `task_queue_*` CRUD (146 tools total, static). The vault now carries the full traceability chain for this feature (24 new objects, 83 audited references). Three live objects were synced to the branch head; historical records were left as recorded. Validation is clean (469 objects, 0 diagnostics). Not done and not claimed: test execution, server reload, commits, `task_queue` vault family registration, memory promotion. The connected server still runs the pre-branch build.

## 13. Lessons Learned

- YAML frontmatter plain scalars must not contain colon-space; quote such values or resync will flag `YAML BLOCK_AS_IMPLICIT_KEY` (three unit-test files hit this).
- A connected MCP server can predate the working tree it serves; fold directly written vault files with `objects_resync`, then confirm with `objects_validate` before claiming the index is healthy.
- Citing tests by name/file in vault criteria is honest evidence of inspection, not of execution; say which was done.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
