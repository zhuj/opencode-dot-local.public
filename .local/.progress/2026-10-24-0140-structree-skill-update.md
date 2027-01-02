---
id: PG-20261024-0140-structree-skill-update-89d9bd9e-4bf1-4202-a49b-ce173a43a43a
title: "Extend Structree skill for materialized graph workflow"
stub: structree-skill-update
created: 2026-10-24-0140
updated: 2026-10-24T01:44:24.629Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Extend Structree skill for materialized graph workflow

> **One-liner:** Extend the project-local Structree skill with accurate guidance for the generated graph CLI and strict materialization workflow.

## 1. Overview

**Problem / Motivation:**

The project added read-model CLI helpers, semantic graph diff, a strict drift gate and a development watcher, but the existing Structree skill only described MCP tools. Agents could miss the new tools or mistake a generated snapshot for source-current vault state.

**Approach:**

Update the sole project-local skill at `.opencode/skills/structree/SKILL.md`. Preserve MCP authority guidance, add exact local CLI commands and state limits, then verify examples against implementation and validate skill structure. User requested Astra for the writing lane.

**Expected Outcome:**

The skill routes exact/current relation questions to source-backed MCP and documents local snapshot-only tools, freshness checks, strict gate and dev-only watcher without implying that graph evidence proves code/tests ran.

## 2. Context & Background

The materialized graph commands and scripts were added in commit `006e9fa`. Only `.opencode/skills/structree/SKILL.md` is in scope. No host configuration, global skill or other project-local skill changes are authorized.

## 3. Goals & Objectives

- [x] Update only the existing Structree skill with implementation-grounded materialized graph CLI guidance.

## 4. Acceptance Criteria

- [x] AC1: Preserve authoritative `objects_relations` MCP guidance and clearly label generated graph commands as local snapshot reads.
- [x] AC2: Accurately document CLI args, defaults, gate/watch semantics, exit codes and write boundaries.
- [x] AC3: Pass the skill structure validator, gate command example, and whitespace/diff review.

## 5. Scope

**In scope:**

One existing `SKILL.md` in `.opencode/skills/structree`.

**Out of scope:**

Creating another skill, changing MCP tools/configuration/source code, modifying global skills, adding eval harness artifacts, committing or pushing.

## 6. Plan & Phases

1. Inspect local skills and implementation contract.
2. Delegate the bounded prose edit to Astra.
3. Parent reviews actual diff and validates skill structure plus representative commands.

## 7. Detailed Checklist

- [x] Inspect the implementation, edit, and independently verify the skill update.

## 8. Blockers & Risks

No blockers. Risk addressed: graph CLI dynamically imports `graph.ts`; skill explicitly says to use trusted generated output rather than claiming generated module imports cannot execute code.

## 9. Decisions Log

Only one project-local skill exists, `.opencode/skills/structree/SKILL.md`; therefore update it rather than creating a competing skill. Keep MCP live-source queries as the precise choice for current vault impact; the graph CLI operates on a generated snapshot.

## 10. Environment & Setup

Project root: `/home/projector/.opencode.v2.projects/opencode-structree.git`. The installed skill validator is `/home/projector/.config/opencode/skills/skill-creator/scripts/quick_validate.py`.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261024-0140 — Started

**Done:** Created progress file and scoped the change to the sole project-local Structree skill. Delegated writing to `doc-updater` using the explicit user-requested route `openai/gpt-6-astra#medium`.

**Done:** Reviewed the exact 63-line addition; removed nonessential update date and clarified that only write-mode materialization writes output. Independently verified coverage example against relation metadata.


### 2026-10-24T01:44:24.629Z — completed

Updated the sole project-local Structree skill with snapshot graph CLI/gate/watch guidance; quick_validate and a real read-only gate and coverage example passed.

## 12. Report

Completed. Only `.opencode/skills/structree/SKILL.md` is modified. `quick_validate.py .opencode/skills/structree` passed. `bun run gate:materialization --out .local/.structree/materialized` passed: 362 complete objects, 0 partial/errors, zero drift. The documented coverage command for `scenario_acceptance_criteria` to `acceptance_test` with `justifies` returned real evidence via `relations.commitsTo`. `git diff --check -- .opencode/skills/structree/SKILL.md` passed. No broader test suite was needed for the docs-only change; no commit or push.

## 13. Lessons Learned

When a Structree skill documents local snapshot tools, explicitly separate snapshot freshness from source-backed MCP results and note that importing generated modules executes them; the CLI is not automatically safe for untrusted graph directories.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
User clarified scope: improve necessary project-local skills under `.opencode/skills` and delegate writing to Astra. Only the `structree` skill exists there. Astra writer identified the generated-module execution boundary and corrected a presumed exit-code detail against the actual CLI. Parent removed a stale “Last updated” date and clarified the `materialize --check` no-write case.
<!-- progress-tracking:interview:end -->
