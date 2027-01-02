---
id: PG-20261128-1737-review-remediation-de28b8e9-2c98-4b2e-a9d6-803e47c3b35a
title: "Implement Astra-reviewed findings at 59bbf8a"
stub: review-remediation
created: 2026-11-28T17:37:49.940Z
updated: 2026-11-28T18:56:09.868Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Implement Astra-reviewed findings at 59bbf8a

> Address the six follow-ups from the November 28 audit using Astra's amended findings.

## 1. Overview

See [the audit](2026-11-28-1703-review.md), PG-20261128-1703-review-7665f37b-de97-4972-b9bf-946dfcf709f6. Astra's read-only findings review is in session `ses_ddcd3d936ffeVuVFaZrgGN90ej`; it upheld three and amended three. The audit remains a historical record.

## 2. Context & Background

Baseline: clean `main`, `59bbf8a233f40dda1b607d00cbc2c3bff84255d7` (Bun 1.4.5). User authorized implementation of the reviewed list. No staging, commit, push, browser, real OpenCode or dependency changes.

## 3. Goals & Objectives

- [x] Implement all six follow-ups with focused evidence.

## 4. Acceptance Criteria

- [x] R59-01: Route only does not change saved direction or node bounds; named and All model plans are covered, with omitted or explicit incoming direction.
- [x] R59-02: Explain that active source rules can restore matching removed placements. Reproduce generated and manual restoration and unmatched removal without canonical changes.
- [x] R59-03: Preserve the frame synchronously delivered by pause, block further simulation input/frames during Stop, and preserve discard and failure paths.
- [x] N28-02: Count estimates once across a depth-capped forest; preserve diagnostics, scoped results, independent roots and export consistency.
- [x] N28-03: Restore missing placements for an existing grouping without adding a canonical relationship; repeated attach is a no-op.
- [x] N28-04: Run a named, local non-browser regression selection from the checked-in workflow.
- [x] N28-01: Restore the repository Biome gate without disabling lint or weakening smoke assertions.
- [x] N28-05: Describe the isolated coverage fixture in the README and label the earlier failure historical.

## 5. Scope

**In scope:** Four behavior corrections, saved-source feedback/docs, and targeted CI coverage. The follow-up authorized N28-01 and N28-05.

**Out of scope:** Unconfirmed compaction hypothesis R59-04, persistent placement exclusions, browser and hosted CI execution, publication.

## 6. Plan & Phases

Stop writer `ses_ddcc40be2ffegBbh1ajDQjD71Q` owned only the control and its existing regression test. Parent owned the other findings, record and combined acceptance.

## 7. Detailed Checklist

- [x] Reconcile all writers, inspect settled diff, and run scoped project checks.
- [x] Fix the baseline Biome failures and run the locally executable editor workflow checks.

## 8. Blockers

Resolved locally: the baseline Biome failure (N28-01) no longer blocks the compiled smoke. Hosted CI and the browser-only projection smoke were not run.

## 9. Decisions Log

- Route only ignores even an explicitly supplied layout direction for persistence; arranging still applies a direction. This matches the editor's disabled control.
- Preserve saved-source union semantics; warn if enabled rules can restore placements. Do not change refresh behavior or add exclusions.
- In the existing grouping path, include only the requested edge and missing endpoints, not unrelated eligible relationships.

## 10. Environment & Setup

Commands ran in the repository root with installed Bun 1.4.5 and locked local dependencies. No dependency installation needed. Tests use disposable fixtures and protocol-only loopback servers.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-28T17:37:49.940Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### 2026-11-28T17:47:41Z: Integrated verification

All six patches are present in the unstaged working tree. The Stop worker reported its own RED/GREEN and the parent inspected the actual changes and ran the combined regression selection. The compiled editor smoke and adjacent checks passed. An existing Biome failure remains outside the six-item authorization.


### 2026-11-28T17:48:26.467Z — blocked

Six Astra-reviewed follow-ups implemented and scoped checks passed. Full CI acceptance remains blocked by the separate, pre-existing Biome findings (N28-01).

### 2026-11-28T18:55:41Z: Both confirmed follow-ups verified

User authorized N28-01 and N28-05. Fixed import order and replaced non-null assumptions in `scripts/smoke-projection-ui.ts` with checked fixture values and strict assertions; no lint configuration changed. README distinguishes the historical report from the isolated coverage test's current setup. No source change for R59-04.


### 2026-11-28T18:56:09.868Z — completed

N28-01 and N28-05 fixed. All eight confirmed findings are addressed; Biome, typecheck, isolated coverage fixture, and local editor regressions and smoke passed. Browser and hosted CI not run.

## 12. Report

| Check | Result |
| --- | --- |
| `bun test src/diagrams/__tests__/layout-directions.test.ts src/diagrams/__tests__/estimation-domain.test.ts src/diagrams/__tests__/planning-mcp.test.ts` | RED exit 1, 41 passed/3 failed: direction changed `left` to `down`, forest counted 3 instead of 2 contributions at 258 nodes, planning omitted the task placement. GREEN exit 0, 44 passed; final direction test expanded to All model and was rerun below. |
| `bun test ./src/diagrams/__tests__/dynamic-layout-stop.test.ts` | Worker report: RED exit 1, 9 passed/1 failed because active controls emitted resume, reheat and update messages during held flush. GREEN exit 0, 10 passed. Parent checked patch and reran this file as part of the CI selection. |
| `bun run test:editor-regressions` | Exit 0, 51 passed across five files. Final output `.tmp/astra-editor-regressions.log`. |
| `bun run smoke:editor` | Exit 0, compiled HTTP smoke passed and 30 protocol/domain tests passed across six files. Last subsequent changes were to a test outside this selector and Markdown only. |
| `bun test src/__tests__/diagram-view-sources.test.ts src/diagrams/__tests__/planning-http.test.ts src/diagrams/__tests__/layout-settings-contract.test.ts` | Exit 0, 20 passed across three files. Output `.tmp/astra-adjacent-regressions.log`. |
| `bun run typecheck` and `git diff --check` | Exit 0 on the integrated patch. |
| Workflow YAML and manifest inspected with Bun/YAML parser | Exit 0: five unique named files exist, and the step runs before the existing Biome and smoke gates. |
| `bun run biome:check` | Exit 1, same 1 error/26 warnings/21 infos as the pristine baseline; no scoped fix applied to the pre-existing failure. |

Not run: real browser rendering/gestures, full repository test suite, hosted CI, production, publication. The Stop test uses the real control and runner with deterministic fake DOM/worker/flush boundaries. The saved-source test uses a supplied selection and the real operation/reconciliation and Gantt row projection; the adjacent source test covers the evaluator. No separate memory promotion.

**Follow-up evidence** (same baseline with all eight in-scope fixes unstaged, Bun 1.4.5):

| Check | Result |
| --- | --- |
| `bun run biome:check --reporter=json --max-diagnostics=none` before the follow-up | Exit 1: 1 import-order error and 26 fatal non-null-assertion warnings, all in the projection UI smoke. Raw report `.tmp/astra-followup-biome-before.json`. |
| `bun run biome:check` after the follow-up | Exit 0: no errors or warnings, 21 informational diagnostics unchanged. `.tmp/astra-followup-biome-after.log`. |
| `bun run typecheck` and `git diff --check` | Both exit 0. |
| `bun test src/__tests__/coverage-gate.test.ts` | Exit 0, 1 passed. The temporary fixture writes `bunfig.toml` and confirms that Bun rejects under-coverage even when its fixture test passes. |
| `bun run test:editor-regressions` | Exit 0, 51 passed. `.tmp/astra-followup-editor-regressions.log`. |
| `bun run smoke:editor` | Exit 0, compiled protocol smoke and 30 tests passed. `.tmp/astra-followup-editor-smoke.log`. |

The locally runnable workflow checks passed. The modified browser-only script was typechecked and linted, not executed. Hosted CI, the full suite, and publication remain unperformed.

## 13. Lessons Learned

No new reusable memory record proposed. The user guide now owns the clarified refresh behavior.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
