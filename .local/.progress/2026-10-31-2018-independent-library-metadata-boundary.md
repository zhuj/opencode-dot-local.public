---
id: PG-20261031-2018-independent-library-metadata-boundary-924de012-ebae-4ca2-a509-184984c718c3
title: "Separate Structree Metadata From The Reusable Library"
stub: independent-library-metadata-boundary
created: 2026-10-31-2018
updated: 2026-10-31T20:43:04.627Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Separate Structree Metadata From The Reusable Library

> **One-liner:** Move introduced Structree metadata contracts and registration into the application while preserving the generic library boundary and application wire behavior.

## 1. Overview

**Problem / Motivation:**

The metadata feature introduced Structree decision/evidence/review schemas, types, profile semantics, tool registration and exports under src/lib. Import confinement alone did not detect this embedded application knowledge.

**Approach:**

Move application-specific metadata and MCP composition outside src/lib; remove the profile flag from generic ObjectDefinition; preserve generic model/file binding infrastructure. Add source-level boundary guidance and focused behavior/export tests.

**Expected Outcome:**

Generic library remains independent (65 tools with core definitions), application adapter remains 67 tools, and CLI remains 73 tools. No live data migration.

## 2. Context & Background

Add only relevant constraints, related work and source links.

## 3. Goals & Objectives

- [x] Separate application metadata from reusable infrastructure without changing application wire behavior.

## 4. Acceptance Criteria

- [x] AC1: No introduced Structree metadata schemas/types/profile interpretation remain in src/lib or its exports.
- [x] AC2: Application metadata CRUD, partial-read refusal, repair/error conventions and checksum guards retain regression coverage.
- [x] AC3: Generic and application MCP composition are tested separately with the same core definitions.
- [x] AC4: src/lib/AGENTS.md and usage documentation state the boundary accurately.

## 5. Scope

**In scope:**

Metadata source moves, application MCP adapter/callers, import/export rewiring, focused boundary tests, documentation/skill references, and the existing architecture record.

**Out of scope:**

Unrelated existing configuration defaults or generic materialization/doctor refactors, dependencies, live migrations, browser tools, real OpenCode tests, staging or commits.

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

- [x] Move metadata modules, compose the application MCP adapter, and verify both generic and application surfaces.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

### Owner Constraint

User on 2026-10-31: "ideally thehe should not be any links from lib to structree-specific things/schemas, so move all introduced changes out of lib and make lib independent (create AGENTS.md there to clarify that this is common non-structree code and should be general indexing/rag/object storage/repo/mcp code, not the project specific)"

This reinforces the existing accepted extract-library decision; it is not a new competing ADR. Accepted scope includes removing the newly introduced generic-library metadata exports/profile coupling, while preserving application behavior. Implementation is in progress, not yet validated.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261031-2018 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### Refactor Handoff

Continued original implementer session ses_e6cd46466ffe1R5EFRo42saued for source/tests only. Parent owns AGENTS.md, docs, skill-reference corrections, progress and final validation. Parent inspected application framework, CLI/materialization composition, generic MCP registration, and the boundary tests. Added src/lib/AGENTS.md. Documentation now distinguishes generic65/application67/CLI73 and removes the claim that generic /lib or /model exports domain metadata. Exact app opt-in API awaits implementation.

### Implementation Reconciled

Source now lives in src/metadata/schemas.ts, types.ts, mcp.ts; application composition is src/mcp.ts. Root and /schemas export MetadataObjectDefinition for application opt-in; generic ObjectDefinition has no profile field. src/materialization-server.ts uses the app adapter. Generic helper src/lib/mcp-tool-context.ts owns only shared repair/error/encoding infrastructure. Parent read these modules, root exports, schema source, new test/metadata-boundary.test.ts, and complete tracked integration diff. No metadata-named files remain under src/lib. Documentation reconciled with actual API.

Parent launched full `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check`. Independent original reviewer session ses_e6cbc7d47ffer7ovMmuMhJF5ZX reviewing the boundary refactor without edits/execution. Build and final results pending. Static skill validator passes; git diff --check passes. Earlier pre-refactor suite/build evidence is not reused for the moved sources.

### Final Verification

At the final source state, `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` passed: Biome checked 311 files without changes, tsc --noEmit passed, Bun ran 976 tests across 113 files with 974 passing, 2 skipped, 0 failures and 5829 assertions. The stdio smoke passed with 73 tools, materialization, CRUD/search, lexical excerpt, repaired arguments, EOF shutdown and crashed-lock recovery. Command exit was 0. These are repository tests, not real OpenCode tests.

`bun run build` passed with exit 0: CLI, recovery, repair and cache worker bundles plus the single-module browser model bundle and declaration build. Static skill validator returned Skill is valid. Independent static reviewer returned no actionable findings after inspecting the moved modules, shared helper, source/export boundaries, application/CLI composition, fixtures, boundary tests, rules and docs. Reviewer did not execute tests; parent owns runtime evidence above.

No source modifications followed these checks. Only this report and the existing architecture record are updated after validation. No staging, commits, bulk vault migration or unrelated cleanup.


### 2026-10-31T20:43:04.627Z — completed

Moved Structree metadata into application adapters; library and model remain generic. Boundary rules and tests added. 974 tests pass with 2 skips, lint, typecheck, 73-tool smoke and build pass; static review found no actionable findings.

## 12. Report

Delivered src/metadata/{schemas,types,mcp}.ts, src/mcp.ts application composition, src/lib/mcp-tool-context.ts generic shared infrastructure, src/lib/AGENTS.md and boundary regression coverage. Root and /schemas own application metadata exports; /lib and /model do not. Generic tools remain 65 with the core registry, application 67, CLI 73; custom Notes remains 10. Existing generic ProjectFileBinding and preexisting library defaults/materialization responsibilities are unchanged. All selected checks passed; two optional model tests remained skipped. No real OpenCode or browser tests ran. The existing accepted extract-library ADR was updated instead of creating a competing decision.

## 13. Lessons Learned

Import confinement does not prevent domain schemas or profile interpretation being embedded inside a generic directory. Pair dependency checks with public-export and runtime composition tests over the same application definitions.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
