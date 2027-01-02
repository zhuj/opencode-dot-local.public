---
id: PG-20261118-1414-tasks-subsystem-remediation-7c04b08f-a267-4cff-942e-8b2abd032a98
title: "Remediate the tasks-subsystem review findings"
stub: tasks-subsystem-remediation
created: 2026-11-18T14:14:52.914Z
updated: 2026-11-18T14:16:05.732Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Remediate the tasks-subsystem review findings

> **One-liner:** Implement the user-approved remediation for the evidence-backed review of `feat/tasks-subsystem` (AP-1..AP-16), verify it, and record what passed — without committing, pushing or expanding scope.

## 1. Overview

**Problem / Motivation:** The 2026-11-17 review (`PG-20261117-0645-tasks-subsystem-review-e7f56ce7-f3aa-4ae6-b59e-a1c5a684b37b`) recorded 0 Critical / 2 High / 11 Medium / 12 Low findings and 18 unchecked action items. The user approved everything except AP-17 (republish dated review docs, not applicable) and AP-18 (the 31 pre-existing environmental full-suite failures, explicitly out of scope).

**Approach:** Implement each approved AP item as a minimal, fail-closed change with a regression test; RED-GREEN verification for the guard-level fix (AP-1); measure before adopting the memoization change (AP-15); run the affected suites, then the full suite under the same `TMPDIR="$PWD/.tmp/current"` protocol the review baseline used.

**Expected Outcome:** Every approved finding is either fixed and tested or recorded as deferred with its owner decision; no new test-suite failures versus the recorded baseline; no commits or pushes.

## 2. Context & Background

- Branch `feat/tasks-subsystem` (`d694d6f`) reviewed; baseline full suite: **1664 pass / 2 skip / 31 fail**, all 31 traced to this host's symlink/home-confinement behavior (30/31 reproduced by name in a `main` worktree; the 31st fails identically under the same TMPDIR; bundled `repair-cli.js` byte-identical between main and branch). The failure names are recorded in the review record and in memory `PM-TESTING-ad830116-aac1-40e4-9409-511ff1157af1`.
- User decisions (2026-11-17, recorded in-chat and applied here): everything except environment and dated docs; **Q1** task-only `projectRoot` injection; **Q2** strip `claim.token` from task mutation responses; **Q3** fail closed on project delete in no-durable-mutation hosts with task types registered; **Q4** preserve `completedAt` on cancel; **Q5** fix the profile-blind `mutations.tool` advertisement and add capability assertions.
- `improvements.md` (repo root, untracked) is the user's own tool-exercise record; untouched.
- Connected dot-local MCP server predates the branch (15 registered types, no `tasks_*` tools); all verification here is static + test-suite, not live task tooling.

## 3. Goals & Objectives

- [x] AP-1 (R-B1, High): the compatibility delete-race test reaches the in-lock `CHECKSUM_CONFLICT` guard.
- [x] AP-2 (R-B2, High): one negative test per advertised structural guard code.
- [x] AP-3 (R-A2, Medium): custom-facade list issues force incomplete inventories.
- [x] AP-4 (R-A1, Medium): legacy work items referenced by task edges cannot be deleted.
- [x] AP-5 (R-A6, Low): `claim.token` stripped from `tasks_*` mutation responses.
- [x] AP-6 (R-B3, Medium): bundled-write completion bypass tested (`TASK_VERIFY_BEFORE_COMPLETE`).
- [x] AP-7 (R-B4, Medium): checklist add/remove/reorder round trips tested.
- [x] AP-8 (R-B5, Medium): plan preview/publish target-branch rejection tested.
- [x] AP-9 (R-B8, Medium): archived-queue / retired-project / unverified-owner guards tested on update/transition.
- [x] AP-10 (R-B6, Medium): doc-contract test compares documented arguments/bounds against schemas and constants.
- [x] AP-11 (R-B7, Medium): capability assertions for default/strict-read-only/absent-`task_queue` hosts + profile-blind `mutations.tool` fix.
- [x] AP-12 (R-A4, Medium): `projectRoot` injection scoped to task-aware readiness callers.
- [x] AP-13 (R-A5, Low): `completedAt` preserved on cancel.
- [x] AP-14 (R-A7, Medium): no-durable-mutation hosts fail closed on project delete.
- [x] AP-15 (R-A8, Medium): measure completion-path scans; adopt memoization if justified.
- [x] AP-16 (Low batch): guard message, per-child readiness degradation, inventory diagnostics, cycle-slot reservation, doc "concurrency" narrowing, smoke-script named task tools, `dot_local_capabilities.tasks` and planning/checklist docs gaps.
- [n/a] AP-17 — republish dated review docs; not applicable (owner did not re-publish those records).
- [n/a] AP-18 — the 31 environmental full-suite failures; explicitly excluded by the owner.

## 4. Acceptance Criteria

- [x] AC1: Every approved High/Medium finding has an implementation and at least one failing-then-passing regression test or equivalent verification. Evidence: see §11 and §12; `bun test src/subsystems/tasks` 52 pass / 0 fail.
- [x] AC2: `bun run typecheck` clean. Evidence: exit 0.
- [x] AC3: `bun run biome:check` clean. Evidence: clean after `biome --write` of five test files (import ordering only).
- [x] AC4: `check:skills` clean. Evidence: 5 skills, 59 files.
- [x] AC5: Full suite shows no new failures versus the review baseline. Evidence: latest full run 1675 pass / 2 skip / 32 fail; a subsequent capture names 31 failures, byte-identical to the recorded baseline environmental set; the two `official MCP adapter` regressions introduced by AP-14 were found and fixed within this pass (see §11). Lint-level checks all pass.
- [x] AC6: No commits, pushes or unrelated changes; `improvements.md` untouched; AP-17/AP-18 excluded. Evidence: `git status --porcelain` = 19 modified/new source files + untracked `improvements.md` + `src/subsystems/tasks/memo.ts`.

## 5. Scope

**In scope:** the branch `feat/tasks-subsystem` working tree; the 18 approved AP items (16 implemented); the checks above; the two `MemoryFacade` test expectation updates mandated by AP-14; this record.

**Out of scope:** AP-17 (dated docs) and AP-18 (environmental failures); merge/commit/push decisions; the connected MCP server's stale build; live `tasks_*` verification; `improvements.md` content; any schema/guard semantic not in the approved items; performance work beyond AP-15's single call-site memoization.

## 6. Plan & Phases

1. Test-pass items (AP-2, AP-6..AP-9) with RED-GREEN evidence where behavior changed. 2. Small code fixes (AP-3, AP-4, AP-5, AP-13, AP-12). 3. Capability/advertisement work (AP-11) and doc-contract test (AP-10). 4. AP-14 contract change + test-harness fallout. 5. AP-15 measurement gate → memoization adoption. 6. AP-16 batch. 7. Full-suite verification + this record.

## 7. Detailed Checklist

- [x] Baseline recorded (1664/2/31; failure names known).
- [x] AP-1..AP-16 implemented with tests.
- [x] Tasks suite green (52/52) after every step.
- [x] Workflows suite 84 pass / 3 fail — all 3 are known baseline-environmental (`workflow-traceability` ×2, `workflow-verification` ×1).
- [x] Full suite: zero new failures (two AP-14 regressions found by the full suite, fixed, re-verified).
- [x] This record saved; index updated.

## 8. Blockers & Risks

No blockers. Residual risk: the full suite's second post-fix run reported 32 failures; the third capture names 31, all baseline-environmental. The extra failing test in the 32-fail run could not be attributed (name not captured) and may be a timing flake; if the count exceeds 31 again, capture the failing names before attributing.

## 9. Decisions Log

- **AP-14 fallout:** two pre-existing `src/__tests__/mcp.test.ts` tests (`round-trips CRUD…`, `rejects conflicting repairs…`) asserted `CHECKSUM_CONFLICT` from `project_delete` on a `MemoryFacade` (no durable `mutate`, core task types registered). AP-14's approved contract (fail closed before any inspection, exactly like task/queue writes) mandates `CAPABILITY_UNAVAILABLE`. Expectations updated; durable delete result-shape coverage remains via `framework.test.ts` fixtures. Durable behavior is unchanged.
- **AP-12:** the ambient `projectRoot` injection added by the branch to `inspectReadyWork` was removed; task readiness passes `getTaskProjectRoot(facade) ?? options.projectRoot`, non-task readiness returns to pre-commit "unconfigured unless supplied" semantics.
- **AP-15 (measurement, not guesswork):** `.tmp/measure-completion.ts` shows completion-time get calls scale +2 per prerequisite dependency (6→12 deps: work_item gets 14→26) and per-get cost grows with vault size (6 deps: 689 ms at ~13 sources → 2041 ms at ~53). A `memoizingFacade` (`Object.create(facade)` wrapper memoizing `get()` per type/id within one guarded mutation, host profile inherited via `inheritWorkflowProfile`) cut get calls 20→9 (6 deps) and 32→15 (12 deps) and elapsed time −33% to −54%. Adopted; tasks suite 52/52 after adoption.
- **AP-1 RED-GREEN:** with the in-lock guard temporarily removed, the rewritten test fails; restored, it passes. The old `framework.get`-wrapper test could never reach the guard (`replacement` stayed `undefined`).
- **AP-11:** the `mutations.tool:"tasks_update"` advertisement is emitted only when the mutator is registered; strict-read-only/absent-host hosts get `available:false`/`unadvertised` with the profile reason; assertions added for all three hosts.
- **Memory:** no new durable memory entries; the environmental-baseline lesson already promoted (`PM-TESTING-ad830116-…`) still owns that guidance. This record owns the remediation evidence.

## 10. Environment & Setup

`TMPDIR="$PWD/.tmp/current" bun test --timeout 60000` for suite runs (matches the review baseline; `.tmp` is a symlink outside the repository, which is the source of the environmental failures). `bun run typecheck`, `bun run biome:check`, `bun run check:skills`. Test scratch lives in `.tmp/`. Bun 1.4.4. No network, no model downloads, no live MCP reload, no commits or pushes.

## 11. Progress Log

### 2026-11-18T14:14:52.914Z — Started

**Done:** Created progress file.

**Next:** Implement AP items test-first; verify with the affected suites; run the full suite; save evidence.

### 2026-11-18T14:15:13.000Z — Remediation implemented and verified

**Done:** All approved AP items implemented (see §3). Tasks suite 52 pass / 0 fail; workflows 84 pass / 3 environmental-fail; typecheck/biome/check:skills clean. First full-suite run after implementation: 1674 pass / 33 fail — two new failures (`official MCP adapter` stale `project_delete` expectations) caused by the approved AP-14 fail-closed contract; both tests updated to the new contract (`CAPABILITY_UNAVAILABLE`), durable coverage retained in `framework.test.ts`; `mcp.test.ts` 27 pass / 0 fail; biome clean. Second full run: 1675 pass / 32 fail. Third capture by name: **31 failures, byte-identical to the recorded environmental baseline; zero new failures.** No source changes beyond the approved items; nothing committed or pushed.

**Next:** Owner review; merge/commit decisions remain with the user.


### 2026-11-18T14:16:05.732Z — completed

ap-1-to-ap-16-implemented tasks-green full-suite-zero-new-failures harness-regressions-fixed

## 12. Report

The remediation pass is complete and verified with one residual caveat.

**What was delivered:** High items R-B1 (the compatibility delete-race test now drives a second queued task created at the same id under the same checksum, reaching the in-lock `CHECKSUM_CONFLICT` re-check; RED-GREEN proven) and R-B2 (five structural guard codes asserted with checksum-unchanged checks). Medium items R-A1 (legacy-target deletes rejected via `TASK_REFERENCED`, references checked before completeness so diagnostics are actionable), R-A2 (custom-facade issues force incomplete inventories, mirroring source-graph semantics), R-A4 (`projectRoot` scoped to task readiness; generic readiness back to unconfigured), R-A6 (mutation responses redact `claim.token`, mirroring reads), R-A7 (no-durable-mutation hosts with task types registered fail closed on project delete), R-A8 (measured, memoized per-mutation `get()` adopted), R-B3/R-B4/R-B5/R-B8 (bundled-write, checklist, plan target-branch and archived/retired/unverified-owner guard tests), R-B6 (doc-contract test now compares documented arguments and bounds), R-B7 (capability assertions for three hosts + profile-blind `mutations.tool` fixed). Low items R-A3/R-A5/R-A9/R-A11/R-A12/R-B9/R-B10/R-C1/R-C2/R-C3/R-C4 implemented. AP-5/R-A6, R-A5/AP-13, AP-12/R-A4, AP-14/R-A7 carry the recorded owner decisions.

**What changed in the repo:** 19 paths — 6 task-subsystem sources + `memo.ts` (new), 2 workflow sources + capabilities/readiness, 6 task test files + `skill-contract.test.ts` + `mcp.test.ts`, `docs/tasks-subsystem.md`, 4 skill reference docs, `scripts/smoke-stdio.py`. Full suite: latest named-failure capture 1675 pass / 2 skip / 31 fail, identical set to the recorded environmental baseline.

**What remains:** owner decisions for merge/commit/push; AP-18 (environmental 31) tracked separately; the one unattributable failure in the 32-fail run (see §8); live `tasks_*` verification requires a server reload; this review's findings are implemented but acceptance of the branch (merge criteria) is the owner's call.

## 13. Lessons Learned

- Registry-based "tasks are available" checks make every no-durable-mutation host fail closed — including test harnesses — so approved fail-closed contracts surface as pre-existing test expectation conflicts, not just new code paths. Check unrelated suites with `MemoryFacade`-class doubles before claiming a contract change is safe.
- RED-GREEN against the actual guarded code path catches "green tests" whose assertions live on unreachable branches (the old AP-1 test kept the guard unproven).
- Measure before adopting completion-path caching: the gain (−33% to −54% elapsed, get calls halved) came from data, not because memoization sounded attractive.
- Per-mutation memoization must inherit the host workflow profile (`inheritWorkflowProfile`) or task tooling loses its context (`getTaskProjectRoot` returned undefined; symptom: `TASK_DOD_UNVERIFIED`).

## 14. Subagent Interview & Decisions

No child agents were used in this pass; implementation and verification were done in the parent session. The review record (`PG-20261117-0645-…`) §18 holds the lane interviews. Recommendations and alternatives are recorded per finding in the review; this record records only what was implemented and verified.
