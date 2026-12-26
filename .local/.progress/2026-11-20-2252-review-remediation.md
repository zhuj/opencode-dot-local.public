---
id: PG-20261120-2252-review-remediation-3d280fc1-69ec-4dfa-ae77-25be4c9f971f
title: "Remediate November 20 dot-local review findings"
stub: review-remediation
created: 2026-11-20T22:52:41.834Z
updated: 2026-11-20T23:26:28.274Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Remediate November 20 dot-local review findings

> **One-liner:** Fix the verified publication, task-graph, and file-index defects, and avoid redundant graph and refresh work where safe.

## 1. Overview

**Problem / Motivation:**

Publish can leave an avoidable partial state; unrelated or repairable graph errors can block task writes; overlapping refreshes can skip requested embedding work.

**Approach:**

Implement in the audit's recommended order, using independent lanes where their write scopes do not overlap. Require deterministic failing-first regressions, then review the combined diff and run integration gates.

**Expected Outcome:**

The four confirmed software issues are fixed and verified without changing live project data or weakening safety guards.

## 2. Context & Background

Baseline: clean `main` at `5c282bb`. Canonical evidence and options: [November 20 project review](2026-11-20-2216-review.md). RV-03's authoritative memory update was already done. Bulk memory index refresh and optional catalog automation are separate decisions, not prerequisites for these fixes.

## 3. Goals & Objectives

- [x] Deliver the confirmed software remediations in the recommended sequence.

## 4. Acceptance Criteria

- [x] RV-02: Fixed-revision cycle fails preview and publication before changing owner/manifest; existing guarded and resumable publishes still work.
- [x] RV-05: Native task inventory excludes unrelated source defects but remains fail-closed for relevant and unclassified gaps.
- [x] RV-06: Exact guarded removal of a diagnosed bad link succeeds only when evidence supports the repair; additions, ambiguity, checksums and claims remain protected.
- [x] RV-01: Concurrent refreshes perform their requested work or report its failure; no independent scans overlap on the same service.

## 5. Scope

**In scope:**

Publication preflight, task inventory/repair, file refresh coalescing, scoped tests and matching documentation. Prefer reuse and traversal proportional to relevant vertices and edges.

**Out of scope:**

Broad refactoring, live source/index updates, browser automation, real OpenCode tests, releases, commits/pushes and optional catalog tooling unless separately requested.

## 6. Plan & Phases

Begin RV-02; RV-05 proceeds independently and precedes RV-06 within the same lane. RV-01 proceeds independently. Reconcile all patches before final checks.

## 7. Detailed Checklist

- [x] Implement RV-02 (publication lane).
- [x] Implement RV-05 and then RV-06 (task-graph lane).
- [x] Implement RV-01 (refresh lane).
- [x] Verify combined implementation and documentation; record actual status.

## 8. Blockers & Risks

No initial blocker. Preserve completeness and cancellation semantics; historical symlink fixture behavior is sensitive to the test environment, so record exact settings and distinguish harness failures from regressions.

## 9. Decisions Log

Adopt audit recommendations with minimal changes. Keep owner writes separate from read-only preflight and keep read-time observations nontransactional.

## 10. Environment & Setup

Bun test runner, skill checks, TypeScript, Biome and disposable stdio smoke. No external dependencies or model downloads for fixtures.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-20T22:52:41.834Z — Started

**Done:** Created progress file.

**Next:** Reconcile publication, task graph and file-refresh lane evidence. Parent owns docs and final integration.

### 2026-11-20 — Lanes reconciled, integration running

- RV-02: one bounded work-item inventory with reused cursor pages, indexed correlations and receipts, and a linear reachable-graph check. Invalid fresh plans fail before binding or modifying the owner; existing resume and per-write guards remain. Preflight does not establish transaction isolation or prove each serial intermediate state.
- RV-05 followed by RV-06: native discovery accepts registered type subsets. Task repair distinguishes acquisition from graph integrity and validates the exact change against one observed revision; generic replacements do not inherit the repair privilege.
- RV-01: one active cache reconciliation; compatible callers share it; embedding work does not disappear behind lexical work. Receipts report completed mode, and cancellation does not release the cache slot early.
- Parent gates: `bun run check:skills`, `bun run biome:check`, `bun run typecheck`, `bun run smoke`, and `git diff --check` passed on the reconciled tree. A combined targeted Bun test run is pending; workflow and file tests use isolated HOME for fixtures requiring a path outside the allowed home.

**Next:** Reconcile combined test output, update this record and close only verified work.

### 2026-11-20 — Combined verification complete

- `bun test --timeout 60000` for `src/subsystems/tasks/__tests__`, `src/lib/source-access/__tests__`, `src/lib/__tests__/library-boundary.test.ts`, `src/__tests__/mcp.test.ts`, `src/__tests__/resilient-list.test.ts`, and `src/__tests__/workflow-profiles.test.ts`: 182 pass, 0 fail in 24 files.
- `bun test --timeout 60000` for `src/subsystems/workflows/__tests__`, `src/subsystems/__tests__`, `src/subsystems/memory-files/__tests__`, and `src/subsystems/progress-files/__tests__`: 247 pass, 0 fail in 24 files. Used temporary `HOME` under the real temporary directory and set `TMPDIR` to that real parent so out-of-home symlink fixtures test the intended boundary. The runner exited 0.


### 2026-11-20T23:26:28.274Z — completed

Four fixes verified: 429 targeted tests, static checks and stdio smoke passed.

## 12. Report

Implemented RV-02, RV-05, RV-06 and RV-01 on the working tree based on `5c282bb`. Targeted integration: 429 tests passed; skills, lint, types, stdio smoke and diff checks passed. No full-suite or wall-clock performance benchmark claim, live vault changes, commit, or push. Existing config memory correction remains; optional catalog automation and derived memory refresh were not performed.

## 13. Lessons Learned

Bounded source discovery and operation-local maps remove repeated graph scans/lookups without substituting a stale cache for a source guard. No new project-memory entry created; details remain with the implementation evidence above.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
