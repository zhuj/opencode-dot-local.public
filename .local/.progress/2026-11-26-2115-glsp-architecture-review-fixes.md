---
id: PG-20261126-2115-glsp-architecture-review-fixes-18bc961f-c61b-4643-ad98-d23c0077d549
title: "Resolve GLSP whole-tree architecture review findings"
stub: glsp-architecture-review-fixes
created: 2026-11-26T21:15:33.668Z
updated: 2026-11-26T21:50:41.574Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Resolve GLSP whole-tree architecture review findings

> Resolve the durability, mount, preview, verification, and documentation findings from the whole-tree Astra review.

## 1. Overview

**Problem / Motivation:** A native write can commit before projection rejects, and ordinary readers can expose prepared diagram transactions. The review also identified incompatible mount and preview paths.

**Approach:** Separate durable outcomes from projections, gate journal observation, share transaction preparation, and extract restart-safe mount admission.

**Expected Outcome:** Truthful native receipts and settled model observations, with focused evidence on the compiled managed editor.

## 2. Context & Background

Branch `feat/glsp`, base `d6bdc1b` plus the existing GLSP integration. Prior owner [GLSP integration](2026-11-26-1652-glsp-modeler-integration.md) is complete and not reopened. Whole-tree Astra review `ses_de678e7a2ffeUv00xAv3ja3YTp`; user accepted the proposed repairs with `apply fixes`.

## 3. Goals & Objectives

- [x] Address the scoped review blockers without migrating data or adding a second authoritative writer.

## 4. Acceptance Criteria

- [x] AC1: Diagram-originated native writes have preflight and truthful committed receipts; independent native access survives over-capacity projections.
- [x] AC2: Prepared journals block model reads, indexing and publication; explicit recovery resolves or preserves conflicting contents.
- [x] AC3: Preview and apply share deterministic storage guards.
- [x] AC4: Mount admission preserves native root identity and checks the restart-safe quota; rejected starts leave no new model state.
- [x] AC5: Compiled managed editor smoke and local integration gates passed. Docs reflect the repaired contracts; Astra reviewed the repairs and approved the final three follow-ups.

## 5. Scope

**In scope:** Diagram source and mount code, relevant contracts, focused tests and compiled editor smoke, affected docs.

**Out of scope:** Unrelated pre-existing changes, real browser/OpenCode tests, migrations and external publication.

## 6. Plan & Phases

1. Independent write/projection/preparation and mount admission lanes; parent owns journal/recovery, compiled smoke and docs.
2. Reconcile shared repository hunks, run focused checks and request Astra re-review of the combined result.

## 7. Detailed Checklist

- [x] Reconciled the writers and ran the final integrated checks.

## 8. Blockers & Risks

Final scoped checks found no blocker. The repository coordinator is still large despite extracting admission and transaction planning. No new whole-tree sign-off, full-suite run, or browser rendering test was performed in this repair pass.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-26T21:15:33.668Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### First durability slice

Parent reproduced the observer leak, then ran `bun test src/diagrams/__tests__/source-files.test.ts --timeout 15000` (11 pass) and `bun test src/__tests__/diagram-journal.test.ts --timeout 20000` (1 pass); these are preliminary until combined validation. The new compiled-editor harness opened a disposable managed project, retrieved a built asset, refused a stale edit, and verified the committed change after reopen. Mutation/preparation and mount admission lanes are in progress.

### Integrated contracts

- Parent re-ran both journal files together (12 pass). Tests distinguish interrupted bytes from settled model API and Studio generations, including post-recovery notification.
- Mount owner reported 20 focused tests passed at the configured 60-second timeout, including the last admission slot, interrupted reservation, real restart, and explicit custom-root behavior. Preparation owner reported 25 focused tests passed before extraction of the non-writing planner. Both reports require parent reconciliation; no directory or user vault was migrated.
- `bun run check:skills`, configured Biome, and diff whitespace checks passed mid-integration. Updated the active editor/SAFe references without reinstating retired features. Next: final combined build/type/test pass and Astra re-review.

### Reconciled waiting on final gates

- Write planner extracted to `src/diagrams/dot-local/transaction-preparation.ts`; admission and directory ownership extracted into small dedicated modules. Parent confirmed all implementation writers have finished. One test-only root TypeScript failure was repaired by its original owner.
- `bun run typecheck`, `bun run biome:check`, `bun run check:skills` and `git diff --check` passed on the reconciled tree (`.tmp/glsp-review-repairs-final-static.log`). `bun run smoke:build && bun run smoke:editor` passed: 279 stdio tools, real compiled managed editor asset/guarded write/restart, and 4 protocol tests. A disposable interrupted transaction was then settled by `bun dist/cli.js diagram-recover` and both view files verified.
- Final focused integration suite output will be in `.tmp/glsp-review-repairs-final-tests.log`. Read-only Astra re-review requested in `ses_de678e7a2ffeUv00xAv3ja3YTp`. Neither the full suite nor browser rendering was run in this follow-up.
- The focused integration run exited 0 on the reconciled tree: 65 passed, 0 failed, 214 assertions across 13 files (`.tmp/glsp-review-repairs-final-tests.log`). Awaiting Astra's re-review before closing.

### Re-review follow-up

- Astra confirmed the original journal and preview reports addressed, but found live retargeting of an auto-admitted child, post-publication projection failure on model creation, and hybrid native data in mutation snapshots. Resumed original mount and native publication writers in separate method ranges.
- Parent wired the confirmed-created outcome through HTTP, browser handling and MCP while preserving the normal result. In-memory MCP receipt test failed prior to the wire adapter and passed afterward. The mount lane owns evidence for when confirmed creation can be reported; the native lane owns the concurrent two-record observation regression.
- A loopback HTTP fixture with an unusable Studio SQLite file returned 201, a committed model ID and a blocked projection without a snapshot; the manifest was present. The native lane reproduced stale A/B combinations for create, update and delete, then passed 17 focused tests using a postcommit scan. The mount lane reports the three live-retarget, early-capacity and late-setup cases green; final reconciliation is pending.
- Reconciled all follow-up writers. Astra approved the three remaining scoped repairs, with no new blockers in those paths. This was a static re-review, not a new whole-tree sign-off. Final typecheck, Biome, skill references, diff check, packaged stdio, compiled managed editor smoke and four protocol tests passed (`.tmp/glsp-review-clearance-{static,smoke}.log`). Final 13-file regression suite is running; the earlier 65-test result preceded these follow-up edits.


### 2026-11-26T21:50:41.574Z — completed

Scoped architecture review repairs verified: 74 targeted tests passed, compiled MCP and managed editor smokes passed, and Astra approved the final follow-ups.

## 12. Report

Final scoped regression: 74 passed, 0 failed, 252 assertions across 13 files (exit 0), `.tmp/glsp-review-clearance-tests.log`. Both TypeScript passes, Biome, skill checks and `git diff --check` passed (`.tmp/glsp-review-clearance-static.log`). Packaged MCP smoke (279 tools), the compiled managed editor asset/guarded edit/restart smoke and 4 HTTP/GLSP tests passed (`.tmp/glsp-review-clearance-smoke.log`). Explicit recovery was tested against a disposable interrupted journal. Astra approved the three final follow-ups in `ses_de678e7a2ffeUv00xAv3ja3YTp`; this was static and scoped. No migrations, commits, real browser/OpenCode tests, or new full-suite run.

## 13. Lessons Learned

Separate a confirmed write receipt from subsequent projection results. Observers should fail closed on a prepared journal rather than recover it silently or publish mixed generations.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
