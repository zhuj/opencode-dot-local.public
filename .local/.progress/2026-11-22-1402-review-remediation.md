---
id: PG-20261122-1402-review-remediation-ae9e0585-f94b-4481-bbf0-f833174d9eae
title: "Fix November 22 project review findings"
stub: review-remediation
created: 2026-11-22T14:02:55.007Z
updated: 2026-11-22T14:28:21.439Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Fix November 22 project review findings

> **One-liner:** Fix N22-01 through N22-06 and verify against the [November 22 audit](2026-11-22-1342-review.md).

## 1. Overview

**Problem / Motivation:** Six independently reproduced findings affect writes, routing and read consistency.

**Approach:** Failing-first regression coverage, three isolated specialist lanes, parent-owned generic relation change and final integration.

**Expected Outcome:** The recorded reproductions no longer fail and existing guards remain intact.

## 2. Context & Background

Baseline: 5c282bb plus the previous uncommitted fixes, dependency upgrades and fixture corrections. Do not undo them or mutate existing live records for testing.

## 3. Goals & Objectives

- [x] Implement and verify all six findings as one integrated checkout.

## 4. Acceptance Criteria

- [x] N22-05: Detect unsafe serial order and blocked creates before request binding; valid order and revision-only controls still publish.
- [x] N22-01: Actual persisted lifecycle status matches the reported transition for accepted YAML forms; missing/invalid data fails safely.
- [x] N22-02 / N22-04: Partial observation cannot overwrite complete routing; doctor distinguishes observed indexes from expected routes and discloses gaps.
- [x] N22-03: Authored tag arrays, including multiword tags, filter correctly before paging/ranking with explicit migration behavior.
- [x] N22-06: Custom encoded relation arrays agree across source graph, materialization and outgoing query; existing partial semantics retained.

## 5. Scope

**In scope:** The six confirmed issues, their documentation, cache compatibility and regression tests.

**Out of scope:** Optional earlier findings, releases, commits, deployments and live source repair or backfill.

## 6. Plan & Phases

Plan validation and lifecycle fixes lead. Memory doctor shares the refresh inventory; tag compatibility is implemented separately. Parent integrates at the service/receipt boundary.

## 7. Detailed Checklist

- [x] Reconcile implementations, docs and tests; run full suite and static/smoke gates.

## 8. Blockers & Risks

No blocking failures. Preview is not transactional; source/write guards remain authoritative. Do not run older writers against upgraded file caches.

## 9. Decisions Log

Use bounded serial-plan simulation, parsed YAML scalar edits, completeness-gated routing, observed index paths, exact tag keys with derived-cache migration, and decoded relations for complete objects.

## 10. Environment & Setup

Bun 1.4.4; working checkout on 5c282bb with previously existing changes preserved. Native integration fixtures used temporary directories and no live model or project data.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-22T14:02:55.007Z — Started

**Done:** Created progress file.

**Next:** Integrate specialist outputs. Generic relation regression first failed with no outgoing edge, then passed after the shared graph builder read decoded fields for complete sources; removed redundant per-document materialization remapping. `bun test --timeout 60000 src/lib/source-access/__tests__/source-graph.test.ts src/lib/materialization/__tests__/materialization-review.test.ts src/lib/__tests__/library-boundary.test.ts`: 19 pass, 0 fail.

### Regression evidence before integration

- N22-05: Both unsafe plan scenarios reproduced before changes; revision-only and safe-order paths remain positive controls.
- N22-01: Focused lifecycle lane observed 11 red tests and 5 passing controls, followed by 16 passing tests after the writer change.
- N22-02: Parent's `bun test src/subsystems/memory-files/__tests__/mcp.test.ts -t 'bounded refresh reports'` returned 1: `cache.complete` was false but `indexRefreshed` was true. Public receipt integration is pending.
- N22-03: Both adapters' exact-tag cases were red before the cache migration (22 failed). No live cache was migrated for tests.


### 2026-11-22T14:28:21.439Z — completed

All six review findings fixed; full suite 1810 passed, 2 skipped, 0 failed.

## 12. Report

All six findings fixed and verified. Full `bun test --timeout 60000`: 1,810 passed, 2 skipped, 0 failed (217 files). Log `.tmp/n22-remediation-suite.l0J69t`. `bun run check:skills`, `bun run biome:check`, `bun run typecheck`, `bun run smoke`, and `git diff --check` passed. A separate disposable stdio probe confirmed tag parity, persistent retirement of a quoted-key record and honest read-only missing-index diagnosis. No commit, push, or migration of live user data was performed.

## 13. Lessons Learned

Behavior and compatibility notes are in the updated file-adapter and planning references. No separate memory promotion.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
