---
id: PG-20261218-2059-review-remediation-f95864af-ea13-42ad-a285-e90273e4e47b
title: "Remediate the 2026-12-18 project review"
stub: review-remediation
created: 2026-12-18T20:59:57.770Z
updated: 2026-12-18T21:11:02.252Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Remediate the 2026-12-18 project review

> Restore verification and remediate the nine findings in the December 18 review.

## 1. Overview

The user approved fixing the findings in the [December 18 review](2026-12-18-1907-review.md). Baseline: `a484d41`; preserve pre-existing ArchiMate, model and source-record work.

## 2. Context & Background

Direct implementation with the same model only. Existing review evidence is the initial red baseline.

## 3. Goals & Objectives

- [x] Address REV-01 through REV-09, keeping prior-review carryovers out of scope.

## 4. Acceptance Criteria

- [x] Root typecheck, focused regression suites and format/schema checks pass locally. The PR workflow invokes the verified storage command; hosted execution is pending the next PR run.
- [x] Both file stores disclose a cold index, explicit legacy storage requires migration, and scoped records read back correctly.

## 5. Scope

**In scope:** REV-01 through REV-09. **Out of scope:** unrelated fixes, browser and real OpenCode execution, deletion, commits and pushes.

## 6. Plan & Phases

Repair tests and typechecking; add focused red/green cases for index readiness and legacy startup; add the checks to CI; reconcile metadata and verify.

## 7. Detailed Checklist

- [x] Restore the typecheck gate and test imports (REV-01/02).
- [x] Correct file-store readiness and legacy admission (REV-03/04).
- [x] Restore doctor test assertions, compare the enabled tool set with the observed baseline, and wire the storage regression command into PR CI (REV-05/06/07).
- [x] Supersede stale configuration guidance and normalize legacy review metadata (REV-08/09).

## 8. Blockers & Risks

No local verification blocker. Hosted CI was not run; the pre-existing generator lists all valid decision rows beneath its active-count heading, so consult frontmatter for the superseded historical row. Existing memory `queue/` routing warnings remain unrelated.

## 9. Decisions Log

- REV-03: return the same typed recovery response as search, not an automatic refresh. Direct ID and strict source reads keep their existing behavior.
- REV-04: reject the two reserved project legacy roots without disturbing unrelated custom roots.
- REV-05: use the same physical temp directory identity as doctor. Both fault injections and all assertions remain in place.
- REV-07: add a separate focused PR step instead of increasing the existing core-integrity command.
- REV-08: use guarded supersession rather than an unlocked memory-body edit, preserving the earlier decision and evidence.

## 10. Environment & Setup

Linux, Bun 1.4.5, working tree based on `a484d41` with scoped modifications. Logs under `../../.tmp/` are local evidence, not source.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-12-18T20:59:57.770Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### 2026-12-18 — Implemented and verified locally

- RED: `bun test src/subsystems/progress/files/__tests__/tools.test.ts src/subsystems/memory/files/__tests__/search-contracts.test.ts src/subsystems/__tests__/subsystem-layout.test.ts --timeout 60000` exited 1. Both cold-cache scenarios returned success instead of an error; explicit `.local/.structree` admission resolved instead of rejecting. The same files passed in the final storage run. Log: `review-remediation-red.log`.
- `bun run check:storage-regressions` exited 0, 91 pass / 0 fail (6 files), including migration, legacy admission, both doctor fault-injection cases, strict/direct file-store access, and the catalog comparison. Log: `review-remediation-ci-storage.log`.
- `bun test src/subsystems/knowledge-graph/__tests__/service.test.ts src/subsystems/safe/__tests__/safe.test.ts src/subsystems/progress/__tests__/progress-dependencies.test.ts src/subsystems/progress/__tests__/progress-diagram-conversion.test.ts src/__tests__/planning-node-bridge.test.ts src/__tests__/doctor-cli.test.ts src/subsystems/__tests__/file-provider-laziness.test.ts src/subsystems/memory/files/__tests__/mcp.test.ts src/lib/__tests__/config.test.ts --timeout 120000` exited 0, 111 pass / 0 fail (9 files). Log: `review-remediation-focused.log`.
- `bun run typecheck`, `bun run biome:check` (1,716 files), `bun run check:skills` (22 skills, 186 Markdown files), and `bun run check:schemas` all exited 0. The strict root check and diagram declaration emit also passed independently with a fresh output directory: `./node_modules/.bin/tsc -p .tmp/review-remediation-types.KtJLUe/diagram.json` then `./node_modules/.bin/tsc -p .tmp/review-remediation-types.KtJLUe/root.json --noEmit`. All compiler strictness settings were retained.
- `progress_files_doctor` reported a complete scan and no diagnostics; the legacy review resolves by ID and indexed search marks it valid. Its original body is byte-identical to `HEAD`. Memory source readback confirmed the new decision is active and the old decision superseded. `git diff --check` passed for remediation paths.


### 2026-12-18T21:11:02.252Z — completed

Addressed REV-01 through REV-09; 202 focused tests and local gates passed. Hosted CI not run.

### 2026-12-18 — Published after separate user approval

Committed the scoped code, tests, CI, documentation, and previously tracked December 7 review metadata as `116c8831c4f7faa6597e431fefdd221aa7ff7036`. Both `git push` calls exited 0; `git ls-remote` independently confirmed `refs/heads/main` at this commit on `origin` and `local`. The unrelated staged ArchiMate diff retained the same checksum. The local memory, review logs and index updates were not published.

## 12. Report

Restored the strict root typecheck and both stale test suites, made cold file stores report recovery steps, enforced the v3 migration guard for explicitly selected legacy roots, restored both doctor race tests, and added the new storage regression command to PR CI. All 202 focused tests passed. Hosted CI, the full suite, live migration, browser smokes and real OpenCode tests were not run. No code files were deleted. The later authorized publication is recorded above.

Artifacts: [current v3 configuration decision](../.memory/decisions/configuration-layering-v3.md), [superseded historical decision](../.memory/decisions/20261020-144500-configuration-layering.md), and [normalized December 7 review](2026-12-07-review-full-codebase.md). The memory and remediation records are local under the repository’s existing ignore policy.

## 13. Lessons Learned

Doctor race fixtures must compare the canonical directory identity, not the spelling of `TMPDIR`. Configuration precedence and defaults are now recorded in the linked v3 memory decision.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
