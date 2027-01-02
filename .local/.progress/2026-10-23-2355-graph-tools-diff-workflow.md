---
id: PG-20261023-2355-graph-tools-diff-workflow-1d2b3b94-b4a6-4445-9b93-351ee646b0cb
title: "Read-model graph tools, semantic diff and daily workflow integration"
stub: graph-tools-diff-workflow
created: 2026-10-23-2355
updated: 2026-10-23-2355
status: active
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Read-model graph tools, semantic diff and daily workflow integration

> **One-liner:** Track progress for Read-model graph tools, semantic diff and daily workflow integration.

## 1. Overview

**Problem / Motivation:**

**Approach:**

**Expected Outcome:**

## 2. Context & Background

Add only relevant constraints, related work and source links.

## 3. Goals & Objectives

- [ ] State the outcome.

## 4. Acceptance Criteria

- [ ] AC1: State a verifiable condition and its evidence.

## 5. Scope

**In scope:**

**Out of scope:**

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

- [ ] Next concrete step.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261023-2355 — Started

**Done:** Created progress file; delegated and completed phase 1 (graph tools: `src/lib/graph-tools`, Sol medium), phase 2 (`src/lib/graph-diff`, Sol medium) and CLI/export integration (`src/graph-tools-cli.ts`, `package.json` exports `./graph-tools`,`./graph-diff`, five CLI commands; fixer Sol medium).

**Next:** Phase 3 completion and final gate.

**Done:** Phase 3 landed (parent-authored): `scripts/materialization-gate.ts` (strict no-partial validation + non-writing drift check, exit 0/2/1), `scripts/materialization-watch.ts` (chokidar, debounced republish only for strictly valid states, keeps last good output), package scripts `gate:materialization`/`watch:materialization`, docs sections for read-model tools and daily workflow, focused gate tests. Gate evidence: 4 tests/15 assertions; real-repo gate run passed (362 objects, 0 partial, drift 0); watch startup cycle clean with clean SIGINT exit.

**Next:** Final repository gate and handoff.

## 12. Report

**Done.** All three approved phases delivered and reconciled (no remaining limitations besides documented: impact reports are candidate lists, policies prove graph rules only, watch is a dev tool with no CI use; diffing two revisions requires CLI `diff --base --compare`).

Verification (re-run by parent at close):
- Focused reconciliations: phase 1+2 libraries 24 tests/84 assertions; integration CLI+existing CLI regression 26 tests/337 assertions; gate script 4 tests/15 assertions.
- Full `bun run check`: Biome clean, `tsc --noEmit` clean, **580 tests passed / 2 pre-existing skips / 0 failures across 582**, 67-tool stdio smoke passed; git leaves no whitespace errors.
- Real-repo `bun run gate:materialization` exits 0 (362 scanned/complete, 0 partial, 0 errors, check clean drift 0); `watch:materialization` startup cycle clean and exits on SIGINT.

## 13. Lessons Learned

Pure read-model helpers plus one loader integration point keep CLI/MCP adapters thin; graph diff pairing needed a deterministic multiset retarget rule (two-adds/one-remove) beyond the brief. TypeScript 7 requires `--ignoreConfig` for `tsc` on scoped entry files; the compiler API surface is not the legacy `createProgram`.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
