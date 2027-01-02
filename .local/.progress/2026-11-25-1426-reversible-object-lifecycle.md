---
id: PG-20261125-1426-reversible-object-lifecycle-0efd54ab-c6dc-4d18-985b-2f795ae5470f
title: "Add reversible object lifecycle and garbage collection"
stub: reversible-object-lifecycle
created: 2026-11-25T14:26:52.499Z
updated: 2026-11-25T15:32:54.647Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Add reversible object lifecycle and garbage collection

> **One-liner:** Hide registered objects reversibly and collect only expired deletions.

## 1. Overview

**Problem / Motivation:**

Deletion removed the authoritative Markdown immediately. Retirement is a different concept and still leaves an object visible to ordinary reads.

**Approach:**

Use optional nullable `archivedAt` and `deletedAt` lifecycle markers, publish them through checksum-guarded tools, and run retention-based collection from writable `serve` processes.

**Expected Outcome:**

Legacy records remain compatible; both marked states are excluded from ordinary object decisions, and a deleted record can be restored before collection.

## 2. Context & Background

Implementation base: `main` at `b49cfdf`, with the preceding verified Structree experiment changes still uncommitted. `src/lib/object-visibility.ts` owns generic visibility; `src/subsystems/workflows/object-lifecycle.ts` and `object-gc.ts` own lifecycle policy and collection.

## 3. Goals & Objectives

- [x] Add reversible archive, delete, and restore operations for registered objects.

## 4. Acceptance Criteria

- [x] AC1: Every built-in registered definition supports both lifecycle fields and reads legacy sources without them.
- [x] AC2: Ordinary native/source-only get, list, search and graphs exclude hidden records, and invalidated paging cannot display the newly hidden record. Verify both underlying source modes and editor adapter behavior.
- [x] AC3: Checksums and claims are preserved; archive is indefinite, and collection removes only eligible deletions. Verify stale restores, independent archive/delete state, and a restore racing collection.
- [x] AC4: SAFe observation content remains immutable while deletion and restoration work; materialization excludes hidden records and links to them.
- [x] AC5: Verify the packaged serve timer on a disposable vault; an expired deletion was removed and an equally old archive was retained.
- [x] AC6: The settled full repository check passed.

## 5. Scope

**In scope:**

Registered objects, including structured memory, work items and SAFe observations. Reversible delete, archive, hidden inventory, restore and configurable collection. Workspace reads and materialized output must respect visibility.

**Out of scope:**

Independent file memory/progress adapters, journal and backup erasure, cascading deletion, real project data deletion, and publishing the change.

## 6. Plan & Phases

Library read projection implemented in one bounded writer lane. Parent reconciled the lane and implemented write policy, tools, collection, editor and materialization integration.

## 7. Detailed Checklist

- [x] Reconcile the writer and run focused regressions.
- [x] Confirm the packaged GC timer and MCP stdio smoke.
- [x] Confirmed the full repository check.

## 8. Blockers & Risks

None. The full repository retry completed successfully.

## 9. Decisions Log

User selected registered objects only and permitted deletion and collection of SAFe observation records without modifying their measurement content. Archive and deletion timestamps are independent; undelete preserves any prior archive. The default retention is seven days. Existing graph and claim safeguards apply. Legacy adapters without guarded mutation cannot hard-delete a lifecycle-aware object.

## 10. Environment & Setup

Bun 1.4.5. Final repository gate: `bun run check` with extended timeout. Build: `bun run build`. Lifecycle integration entry point: `bun test --timeout 60000 src/__tests__/object-lifecycle-mcp.test.ts`.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-25T14:26:52.499Z — Started

**Done:** Created progress file.

**Next:** Define visibility and destructive-operation boundaries.

### Reconciled implementation

The source visibility lane reproduced five intended failures, then passed 66 targeted tests and 15 source-search regression tests. The parent reproduced missing `objects_archive` and the editor cursor exposure before fixes. The settled focused compatibility batch passed 46 tests across five files after reconciling schema hashes, inventories, history event semantics, and ID reuse after collection. `bun run typecheck`, source and compiled MCP stdio smoke (246 tools), `bun run build` and `git diff --check` passed. A disposable vault with two pre-aged fixtures confirmed that compiled writable `serve` scheduled collection of only the deletion and shut down cleanly; the live vault was not used. The full gate is pending.

### Full-check retry

The first full test run finished with 1,957 passes, two skips and three failures. It exposed checks that still expected unguarded deletion, immediate unlink through a relocated vault, and required lifecycle fields in repair schema. Updated these tests to assert the new contract: a current checksum for deletion even in compatibility mode, source preservation before collection with safe symlink-backed collection later, and optional nullable lifecycle timestamps. The focused rerun passed all three (46 assertions). No production source changed after the first full gate. Started a fresh full check against the settled tests.


### 2026-11-25T15:32:54.647Z — completed

Full check passed with 1960 tests and stdio smoke. Scheduled collection verified in a disposable vault.

## 12. Report

Final `bun run check` on `main` at `b49cfdf` with both uncommitted feature sets passed skill validation, Biome, typecheck, and all 1,960 executed tests (2 skipped, 0 failures) across 232 files. Source and compiled stdio smoke passed with 246 tools. `bun run build` and `git diff --check` passed. The compiled server's automatic collection was verified against a disposable vault only. Nothing was committed or pushed.

## 13. Lessons Learned

Ordinary read projections must exclude known hidden identities even when stale caches, retained cursors, or independent materialization scans still contain their source bytes. GC verifies a complete observed record, the deletion timestamp, and the exact checksum under the writer lock before unlinking it.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
