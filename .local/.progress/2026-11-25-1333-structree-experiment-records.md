---
id: PG-20261125-1333-structree-experiment-records-c3ff1920-a469-49d1-9e4a-71148fd797cb
title: "Add Structree experiment and run records"
stub: structree-experiment-records
created: 2026-11-25T13:33:38.459Z
updated: 2026-11-25T14:03:11.502Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Add Structree experiment and run records

> **One-liner:** Record repeatable experiments and retain the report and verdict of every attempt.

## 1. Overview

**Problem / Motivation:**

Scenarios describe intended behavior, not investigations whose verdict may be negative, inconclusive, or aborted.

**Approach:**

Store a project-owned definition and a separate, linked run for each attempt. Runs retain the authored procedure that was used even when the definition is revised.

**Expected Outcome:**

Investigators can reproduce prior runs, compare reports, and trace purpose without treating a verdict as scenario verification.

## 2. Context & Background

Implementation base: `main` at `b49cfdf`. The source contracts live in `src/subsystems/structree/schemas/experiment.ts`; see `.opencode/skills/dot-local/references/subsystems/structree.md` for the authoring contract.

## 3. Goals & Objectives

- [x] Model experiments separately from scenarios and preserve multiple run reports.

## 4. Acceptance Criteria

- [x] AC1: Definition has a typed project owner, optional purpose links, and bounded setup, steps, and criteria; the registry and domain tests exercise this shape.
- [x] AC2: Distinct run records preserve the applied procedure across definition edits and reject inconsistent criterion results; the focused domain test passed with 21 cases.
- [x] AC3: MCP exposes both types; the authored run is traceable toward its criteria but does not count as a test. The in-process trace test passed in the initial integration batch, and compiled stdio confirmed 29 definitions and 254 tools with both optional file adapters.
- [x] AC4: The settled repository check passed after updating the tool inventories and seed data.

## 5. Scope

**In scope:**

Structree schema, registry, generic object tools and editor catalog, purpose trace, documentation, and tests.

**Out of scope:**

Executing protocols, treating verdicts as verification, or adding a dedicated visual history or experiment runner.

## 6. Plan & Phases

Domain implementation was delegated to one scoped writer. Parent owns integration and final verification.

## 7. Detailed Checklist

- [x] Reconciled the final `bun run check` result before closing.

## 8. Blockers & Risks

None. The extended retry completed successfully.

## 9. Decisions Log

Separate run objects rather than an array on the definition: reruns have distinct IDs and reports, preserve the procedure snapshot, and do not grow or rewrite the definition source.

## 10. Environment & Setup

Bun 1.4.5. Focused domain command: `bun test src/subsystems/structree/__tests__/experiment-domain.test.ts`. Full repository command: `bun run check`. Build and compiled transport: `bun run build` and `OBJECT_MCP_CLI=dist/cli.js bun run smoke`.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-25T13:33:38.459Z — Started

**Done:** Created progress file.

**Next:** Integrate experiment and run records into the registry and trace, then verify the resulting tool surfaces.

### Integration checkpoint

**Observed:** Domain RED failed at `UNKNOWN_TYPE`, then the focused domain lane passed all 21 cases. Initial integration: 323 passed; five expected-inventory failures exposed remaining old counts. Updated the expected counts without weakening the checks. The build and compiled smoke passed; both file adapters yielded 254 tools and 29 definitions, including all ten experiment CRUD operations.

**Next:** Await the settled full repository check and resolve any failures by cause.

### Repository-check retry

**Observed:** The first `bun run check` passed skill validation, Biome, and typecheck; the test phase reported missing seed examples and an outdated CLI status type list, then hit the 600-second shell limit (exit 143).

**Change:** Added an explicitly illustrative aborted run and its definition to the seed data, without claiming a measurement or real observation, and updated the CLI inventory assertion.

**Next:** Confirm the affected sample and CLI checks and the extended full run.


### 2026-11-25T14:03:11.502Z — completed

Full check passed with 1948 tests and stdio smoke.

## 12. Report

`bun test --timeout 60000 src/__tests__/sample-data.test.ts src/__tests__/cli.test.ts src/__tests__/knowledge-graph-schema.test.ts`: 15 passed, 0 failed. Final `bun run check` on `main` at `b49cfdf` with the experiment changes passed skill validation, Biome, typecheck, and 1,948 tests (2 skipped, 0 failed) across 230 files. Stdio smoke passed with 241 tools configured. The build and compiled CLI smoke also passed. The changes were not committed or pushed.

## 13. Lessons Learned

New core registrations affect CLI status, sample coverage, schema and tool inventories, and optional file adapter compositions; the full check covered those integration points.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
