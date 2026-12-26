---
id: PG-20261023-1158-typed-materialization-843c9b5a-8173-4f77-bcb5-78b33eabd87f
title: "Typed model library and deterministic vault materialization"
stub: typed-materialization
created: 2026-10-23-1158
updated: 2026-10-23T13:23:07.748Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Typed model library and deterministic vault materialization

> **One-liner:** Build a pure dist-backed model library and a source-authoritative, deterministic TypeScript read model of the vault.

## 1. Overview

**Problem / Motivation:**

Make vault objects, registered relations and explicit implementation/test/documentation bindings usable in typed code and handwritten Bun correctness policies.

**Approach:**

Keep Markdown authoritative. Read without framework initialization or reconciliation, validate the snapshot, emit data-only TS modules and a provenance/ownership manifest, then check types and policies. The investigation proposal in chat was approved by the user's `go`.

**Expected Outcome:**

`@local/object-mcp/model` exposes built JS and declarations; a separate materializer offers validation and non-writing drift checks; CLI/MCP integration does not expose arbitrary execution.

## 2. Context & Background

Existing tolerant-document-read work owns dirty filesystem/framework/MCP/types/vault files and associated tests/docs. Preserve it. The retained child belongs to a different parent and its lifecycle cannot be queried here. New implementation writes are isolated; shared integration must be surgical and reviewed against the current source.

## 3. Goals & Objectives

- [x] Provide typed references and source/file links without eager cyclic object imports.
- [x] Generate deterministic, independently checkable TS from registered object definitions and the source files.

## 4. Acceptance Criteria

- [x] AC1: Build pure model JS plus matching declarations into `dist/model`; import from the package export.
- [x] AC2: Materialization emits stable catalog, graph, object modules and manifest; repeated generation/check finds no drift.
- [x] AC3: Focused negative tests cover invalid/partial sources, graph defects, unsafe/missing file bindings, unowned output and drift without source mutation.
- [x] AC4: Generated TS passes a dedicated typecheck and handwritten Bun policies; invalid type/reference fixtures fail the checker.
- [x] AC5: CLI and MCP validation/materialization use explicit scoped roots and never initialize indexing or execute generated code.
- [x] AC6: Review the actual artifacts and run the final repository gates after reconciling writers; report unrelated failures separately.

## 5. Scope

**In scope:**

Pure descriptor/reference read model; source-backed generator; validated `metadata.fileBindings`; validation and drift tools; dist export; focused tests and small policy examples.

**Out of scope:**

Round-trip editing, generating application behavior from prose, automatic repair, arbitrary execution MCP tool, new dependencies, live models, browser/OpenCode runtime tests, commits and unrelated cleanup.

## 6. Plan & Phases

1. Backend specialist implements new model/materializer modules and focused tests; parent owns acceptance.
2. Parent integrates packaging and dispatches bounded CLI/MCP/example work once the API is settled.
3. Parent reconciles artifacts, obtains focused independent review, then runs the final gate once.

## 7. Detailed Checklist

- [x] Review the specialist's core API and focused red/green evidence.
- [x] Integrate package/build, CLI/MCP tools and runnable policy examples.
- [x] Validate generated output, type safety, runtime policies and repository regression scope.

## 8. Blockers & Risks

The scoped feature has no known failing affected check. The repository-wide gate is not green: unchanged `test/database.test.ts:628` expects REGEXP registration to be unavailable for Bun, while installed Bun 1.4.4 exposes `Database.function`. SQLite driver/database/REGEXP implementation and that test are unchanged from HEAD. Do not silently fix this unrelated expectation or claim the full suite passed. Remaining documented product limits: per-file publication rather than directory transaction; interrupted-publication recovery requires inspect/archive/regenerate; symbol bindings are descriptive; graph policies do not prove implementation behavior. The host refused a second independent static-review continuation after restart, so regression checks and parent artifact inspection establish the fixes, not a claimed reviewer reapproval.

## 9. Decisions Log

The approved initial package boundary is a new dist-backed `/model` subpath, leaving existing source exports unchanged. The materializer is separate from the pure library. IDs are unique within type, not globally. Registered semantic relation metadata governs links; arbitrary metadata strings are not file paths. Encoded dates stay strings. Bun build emits JS, not declarations, so `tsc` owns declaration generation.

Final integration moved the pure implementation under `src/lib/model` to satisfy the existing generic-library import boundary, preserving the approved public `/model` export and dist paths. Existing CLI usage/argument contracts remain intact; new commands are additive. The synthetic stdio gate now expects 67 tools and actually exercises validation, publication and clean check over both source and built CLI entrypoints.

## 10. Environment & Setup

Installed Bun is 1.4.4; existing package pins TypeScript 7.0.2 and Effect 4.0.5. Use the repository's `bun test`, `bun run typecheck`, `bun run biome:check`, build and synthetic stdio smoke commands. Scratch directories use `tmpdir()` and `mkdtemp()` with the approved project-local TMPDIR.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261023-1158 — Started

**Done:** Created progress file; refreshed source/worktree baseline; delegated new model/materialization modules to `ses_e975ec2e8ffeZJp5K8FsV5G2EP` with isolated write ownership. Added the dist-backed export and declaration build configuration.

**Next:** Integrate the accepted core API without modifying unrelated tolerant-read behavior, then inspect artifacts and run proportionate checks.


### 2026-10-23T13:23:07.748Z — completed

Scoped implementation verified: 51 affected tests, build, typecheck, source and dist MCP smoke, and 362-object generated graph pass. Full repository gate retains the unrelated Bun REGEXP expectation failure.

## 12. Report

### Latest Follow-Up: REGEXP Gate Resolved

The user subsequently requested the REGEXP test fix. The failing driver-name assumption was reproduced, then replaced with a function-registration capability expectation while preserving all matching/invalid-pattern assertions. Explicit-disable tests now run for both drivers, and the obsolete Bun capability comment was corrected. No production behavior changed.

Final `bun test test/database.test.ts`: 35 pass, 0 fail, 219 assertions. Final `bun run check`: Biome clean (153 files), TypeScript passed, 545 tests passed with 2 existing skips and 0 failures (547 selected, 3,960 assertions), and the 67-tool stdio smoke passed. This supersedes the original-handoff REGEXP gate limitation retained below; the repository gate is now green for this checked revision.

### Final Outcome And Evidence

All delegated artifact handoffs arrived and were inspected. The parent reconciled the model/materializer, adapters, custom-plugin example, policy fixtures and documentation. The four independent-review findings were reproduced and corrected; final focused regression selection includes those cases and legacy CLI/library-boundary behavior.

- `bun run check` ran once after writer reconciliation: Biome and TypeScript passed; Bun selected 545 tests with 538 pass, 2 pre-existing skip, 5 fail. Four failures were task-related (two legacy CLI contracts, temporary-root cleanup, generic-library import boundary) and were corrected. The fifth is the unrelated unchanged Bun REGEXP expectation described above. The script stopped before smoke, so smoke was run separately.
- Final affected selection: `bun test test/cli.test.ts test/library-boundary.test.ts test/model.test.ts test/materialization*.test.ts examples/materialization/policies.test.ts`: 51 pass, 0 fail, 413 assertions across 12 files. This rechecks all inputs invalidated by the four corrections; unaffected full-suite results are retained, not extrapolated into a fresh full-suite pass.
- Final `bun run biome:check`: 153 files, no fixes/errors. Final `bun run typecheck`: exit 0.
- Final `bun run build`: CLI bundled 81 modules; pure model bundled one module; declaration emission passed. Dist model package import and pure declaration closure were inspected.
- `bun run smoke` and `OBJECT_MCP_CLI=dist/cli.js bun run smoke`: both passed, 67 tools, source validation/materialize/check round trips, CRUD/search, EOF shutdown and crashed-lock recovery.
- `bun examples/materialization/run.ts`: generated scope compiled, both invalid catalog-reference fixtures rejected, three handwritten Bun policies passed. Retained lane separately demonstrated each of three deliberately broken policy fixtures failing only its intended policy.
- Actual configured vault read-only validation: 362 scanned/complete, 0 partial, 0 errors. Materialized to `.local/.structree/materialized`: 365 owned outputs; immediate non-writing check was clean with zero drift. The actual generated `graph.ts` passed strict installed TypeScript CLI checking, then Bun imported it and resolved all 1,089 references across 362 objects.
- New source-file size check: 32 files; largest 159 substantive lines; none over 250. `git diff --check` passed before final documentation/progress updates and is rerun at handoff.

No existing vault Markdown, unrelated tolerant-read implementation, OpenCode configuration, dependencies or tests were deleted or weakened. No live OpenCode/browser/model test, commit or push was performed. Generated output and dist are local derived artifacts.

### Implementation Checkpoint

The core model/materializer and CLI/MCP adapters are written. Parent built `dist/cli.js`, `dist/model/index.js` and matching declarations successfully; the package model import also passed. Adapter lane reported 7 focused tests/68 assertions passing without modifying existing MCP/framework modules. A static reviewer returned four required findings, each reproduced by the parent (5 failing regression cases): undeclared cross-field containment limits, encoded rather than decoded plugin relation semantics, stale file bindings at publication, and missing generator version. Parent fixed all four, plus project-local staging; the focused review/generated/policy selection then passed 10 tests/26 assertions.

Restart recovery is degraded: task status reports stopped/unconfirmed and both continuation and revival are refused. Delayed completion notices and example writes nevertheless arrived. Parent briefly began the example fallback, then inspected the coherent retained-lane artifacts and stopped overlapping example edits. Preserve all sessions; do not launch duplicate lanes. Final reconciliation must inspect the actual examples/docs and wait for the owning lane's terminal handoff. A second static review was requested in the same reviewer session but the host refused continuation; it is not counted as passed. Final full repository validation remains pending.

TypeScript 7.0.2's package root exposes version metadata rather than the legacy compiler API. Generated-code checks use the installed TypeScript CLI, not an assumed `createProgram` export. No compiler dependency or version was changed.

Scoped implementation delivered; the full repository gate remains failed for the explicitly recorded unrelated REGEXP expectation. No green full-suite or final independent-review reapproval is claimed.

## 13. Lessons Learned

Generic relation descriptors address decoded plugin paths, while generated headers preserve wire data. Precommit source checks must also cover external project bindings. Pure reusable source belongs under `src/lib` in this repository even when its public export points at dist. TypeScript 7's installed CLI is the stable check path used here; its package root is not the old compiler API.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
