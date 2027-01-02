---
id: PG-20261102-1243-agent-memory-progress-workflows-ee7ebac9-7d35-4c88-a250-aa4ce55fe05e
title: "Agent-Friendly Memory And Progress Workflows"
stub: agent-memory-progress-workflows
created: 2026-11-02-1243
updated: 2026-11-02T14:59:41.672Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Agent-Friendly Memory And Progress Workflows

> **One-liner:** Deliver low-ceremony memory and progress journeys without copying local's tool surface.

## 1. Overview

**Problem / Motivation:**
LLMs should not need storage paths, complete object schemas, timestamps, or administrative setup to preserve useful context.

**Approach:**
Separate durable memory and task state under compact intent tools, composed at the application boundary. Preserve existing APIs and guarded writes.

**Expected Outcome:**
A new agent can plan work, recall knowledge, checkpoint, and resume with bounded context and explicit uncertainty.

## 2. Context & Background

Baseline: existing `src/memory` domain, root registry/MCP composition, and generic `src/lib`. Accepted conversation plan is recorded in `docs/agent-workflows.md`. Prior Astra comparison is advisory, not an implementation contract or authority to migrate data.

## 3. Goals & Objectives

- [x] Provide compact memory and progress journeys usable without internal schema knowledge.

## 4. Acceptance Criteria

- [x] Minimal memory capture and revision preserve source/checksum safeguards; recall and review are bounded and truthful.
- [x] Plan/update/block/pause/resume/complete work with implementation and verification state separated.
- [x] Unified resume supplies work context and explicitly requested relevant knowledge without implicit promotion.
- [x] Focused journey tests, full project tests, typecheck, lint, build and synthetic stdio smoke pass, or failures are explicitly documented.

## 5. Scope

**In scope:**
Application-domain tools, schemas, composition, tests, docs and project-local Structree usage guidance.

**Out of scope:**
Migration/cutover, deletion of local tools or records, automatic transcript capture or promotion, harness configuration, external model setup, browser tools, commits and real OpenCode tests.

## 6. Plan & Phases

1. Record accepted experience contract (parent).
2. Parallel memory and progress domain implementation (isolated specialist ownership).
3. Compose unified context, exports and guidance (parent).
4. Reconcile artifacts, independent review and project checks (parent).

## 7. Detailed Checklist

- [x] Inspect composition and record authorized implementation scope.
- [x] Memory lane: `ses_e63b9ec0fffesdRsSCj4wEcpRB`, owns `src/memory/**` and new workflow tests.
- [x] Progress lane: `ses_e63b96908ffeTrFSnT5cN6AwbM`, owns `src/progress/**` and new progress tests.
- [x] Integrate and document after receiving stable contracts.
- [x] Review actual artifacts and verify affected journeys and regression gates.

## 8. Blockers & Risks

CodeGraph index refuses changed composition files; current raw reads used without indexing. Source safety and stale-write guards must not be weakened. Existing exact tool/type-count assertions will require deliberate additive updates.

## 9. Decisions Log

Nov 2: user said “go implementing” after plan for both memory and progress. Reuse that approval; no new migration/config authorization inferred. Keep low-level APIs compatible. Mechanical defaults may be generated, but approval, evidence and verified truth must never be invented.

## 10. Environment & Setup

`bun test`, `bun run typecheck`, `bun run biome:check`, `bun run build`, synthetic `bun run smoke`. Lane owners run focused tests only; parent runs full suite after reconciliation.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261102-1243 — Started

**Done:** Created progress file.

**Next:** Reconcile lane contracts and add application-level composition and concise guidance.


### 2026-11-02T14:59:41.672Z — completed

Intent memory progress and session tools delivered; two review findings corrected and re-review approved; full-suite baseline plus post-fix 23 scoped tests lint types build and 96-tool smoke pass. No migration harness changes or commit.

## 12. Report

Implementation delivered; both required static review findings resolved and focused
re-review approved. Parent inspected the artifacts and ran the checks below.
Full suite: 1093 passed, 2 skipped, 0 failed, 7575 assertions across 132 files.
`bun run typecheck`, `bun run biome:check`, `bun run build`, `bun run smoke`,
and `OBJECT_MCP_CLI=dist/cli.js bun run smoke` all exited 0. Both smoke paths
advertised 96 CLI tools. Full test output is `.tmp/agent-workflows/tests.log`.
These results predate the targeted review corrections below and are baseline
evidence, not proof that those corrections have passed.

## 13. Lessons Learned

Keep source-page exhaustion distinct from complete classification: unreadable,
partial or unverified sources can prevent meaningful completeness claims even
when no continuation remains. Preserved verification is authored historical
evidence, not a fresh run. Deliberately captured the reusable architecture in
Structree memory `memory-07a9595d-21a3-45e4-8ee7-15086a021fb0`; this was a scoped
manual reconciliation, not automatic promotion.

### Verification Checkpoint

Both implementation lanes and integration are terminal. Parent inspected memory
capture/recall/source scanning, progress mutations/dependency inspection, unified
context, shared composition and compatibility diffs. Added the missing planned,
not-run work-item sample without weakening seed-coverage tests. Static reviewer
`ses_e638ccfefffePxNOLdKrYjCC0r` is still pending. No migration, harness changes,
commits, model setup or real OpenCode tests performed. Next action: reconcile
review findings, run affected checks for any corrections, then close this record.

### Static Review Corrections

Reviewer requested two changes: identity-unverified progress sources must remain
diagnostic-only (resume/session must fail closed), and progress review must not
claim exhaustive matching results when partial/ambiguous sources remain. Parent
confirmed both against `source.ts` and `reads.ts`. Progress specialist session
`ses_e63b96908ffeTrFSnT5cN6AwbM` resumed with focused regression-test ownership;
the interrupted empty tool call before the restart did not launch this work.
README stale domain/example counts corrected. Verification freshness preservation
and progress payload-size limits are now explicitly documented, not silently
changed into automatic invalidation or an invented token guarantee.
Next action: inspect the correction diff, run affected checks and recheck the two
review findings. Preserve the successful full-suite baseline rather than rerun
unrelated unchanged tests solely because the server restarted.

### Final Verification And Handoff

After corrections parent ran all six progress/session test files: 23 passed,
0 failed, 134 assertions. `bun run typecheck`, `bun run biome:check` (364 files),
`bun run build`, and `OBJECT_MCP_CLI=dist/cli.js bun run smoke` exited 0; smoke
reported 96 tools and all gates passed. `git diff --check` is clean. Earlier
full-suite evidence above is reused for unchanged behavior; it was not rerun
after the localized corrections. Reviewer rechecked the two fixes and associated
regressions, approved with no remaining required changes in that scope.
`objects_validate` reports 438 complete records, 0 partial, 0 errors.

No migration, legacy deletion, harness configuration change, commit, model setup
or real OpenCode/browser test was performed. Progress field/page limits are
finite but there is no total progress response character budget; this is
documented, and no measured usability gain is claimed. Optional future evaluation
and cutover remain outside this implementation. Next action: user can exercise
the new intent tools; migration or harness replacement needs separate approval.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
User correction: “structree should be much easy to use by llm/harness than local (do not copy implementation/tools as is, just borrow/acquire best practices and principles, if any)”. Both lanes briefed to honor this, with parent owning integration and validation.
<!-- progress-tracking:interview:end -->
