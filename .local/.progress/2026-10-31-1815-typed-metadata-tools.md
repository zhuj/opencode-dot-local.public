---
id: PG-20261031-1815-typed-metadata-tools-9a7cd9af-7f2c-4ce6-a069-5d37f9b82ce7
title: "Typed Metadata Structures And MCP Tools"
stub: typed-metadata-tools
created: 2026-10-31-1815
updated: 2026-10-31T18:45:02.648Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Typed Metadata Structures And MCP Tools

> **One-liner:** Implement optional typed metadata and focused, checksum-guarded MCP tools without migrating existing records.

## 1. Overview

**Problem / Motivation:**

Inspection of 437 records found useful metadata conventions without shared schemas: 98 fileBindings, 91 reviewedHead values, and legacy execution strings. The user approved implementing structures and tools for decision statuses, fileBindings, evidences, and reviews.

**Approach:**

Keep custom metadata open; add optional reserved blocks and an ADR-only decision interpretation. Expose objects_metadata_get/update using existing source reads and guarded updates. Preserve legacy keys and avoid bulk migration.

**Expected Outcome:**

Exported types/schemas, advertised MCP inputs, validation at ordinary CRUD boundaries, focused mutation tools, deterministic regression coverage, and usage documentation.

## 2. Context & Background

Add only relevant constraints, related work and source links.

## 3. Goals & Objectives

- [x] Deliver typed metadata structures and usable MCP tools.

## 4. Acceptance Criteria

- [x] AC1: Existing empty/custom/legacy metadata remains readable and writable.
- [x] AC2: Malformed reserved structures are rejected by ordinary CRUD and focused tools.
- [x] AC3: Focused updates preserve unrelated fields and refuse stale checksums.
- [x] AC4: Documentation matches exported structures and protocol behavior.

## 5. Scope

**In scope:**

Optional decision status, file-binding, evidence and review structures; two focused MCP tools; tests and documentation.

**Out of scope:**

New object types, relation semantics, automatic body-link extraction, live vault migration, test-execution modeling, OpenCode configuration, real OpenCode tests, external services/model inference/downloads.

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

- [x] Integrate the developer-backend implementation, then inspect artifacts and run permitted checks.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

- User clarified implementation in code and MCP tools, not design-only vault records.
- Optional metadata blocks preserve old documents and custom keys. Reserved-key values must now conform; no implicit migration.
- Decision statuses are authored labels, not an authorization machine. Evidence and review history do not imply runtime test success.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261031-1815 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### Implementation Handoff

Developer-backend session `ses_e6cd46466ffe1R5EFRo42saued` owns code and focused tests. Parent owns documentation and integration validation. New tools use explicit timestamps and existing checksums, preserve body and unrelated metadata, and reject partial objects. Parent prepared `docs/typed-metadata.md` from the accepted contract; reconcile against actual implementation before completion.

### Integration Verification

Implementation returned with 137 focused passes and a selected framework test, plus typecheck and scoped Biome checks. Parent inspected the new schemas, tool handlers, model interfaces, fixture/schema tests, and existing-file diff. CodeGraph auto-sync is disabled; current files were read directly rather than relying on the frozen index.

Parent updated the stdio inventory expectation to 73 and explicitly checks that both metadata tools are advertised. On the combined code revision, `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` passed: Biome checked 308 files; typecheck passed; 967 tests passed, 2 optional live-ONNX tests skipped, 0 failed across 112 files; stdio smoke passed with 73 tools, materialization, CRUD/search, lexical excerpts, relaxed arguments, EOF shutdown, and crashed-lock recovery. Embeddings were disabled in smoke; no real OpenCode tests or live model checks ran.

`bun run build` passed for CLI/recovery/repair/cache worker and the dependency-free model bundle/declarations. Parent reconciled documentation with actual return shapes, exported types, generic-base compatibility, and metadataProfile opt-in.

Independent read-only review is assigned to `ses_e6cbc7d47ffer7ovMmuMhJF5ZX`; final acceptance awaits its findings. No bulk vault migration or materialized-vault regeneration was performed.

### Review Complete

Independent reviewer returned no actionable correctness, compatibility, API, or test-adequacy findings across the scoped implementation, tests, documentation, and supporting boundary code. The review was static, not a separate runtime check. Parent verification above remains the runtime evidence for the combined code revision; no application changes occurred after those checks.


### 2026-10-31T18:45:02.648Z — completed

Typed metadata schemas and two guarded MCP tools implemented and reviewed; 967 tests pass, 2 optional skips, Biome, typecheck, build and 73-tool stdio smoke pass; no live vault migration or OpenCode tests.

## 12. Report

Implemented optional core metadata schemas and exported interfaces for fileBindings, evidences, reviews, and ADR decision status. Added source-backed objects_metadata_get and checksum-guarded objects_metadata_update, with explicit custom-host metadataProfile opt-in. Focused tests and the parent full check/build passed as recorded above. Documentation is in docs/typed-metadata.md with a README link. No live vault records, OpenCode configuration, dependencies, or staging state were changed by this implementation. Existing running servers need restart/reconnection to expose the built tools; no host restart was performed. Malformed preexisting values under reserved keys are not automatically migrated. Optional live-model tests remain intentionally unrun.

## 13. Lessons Learned

Keep the generic library BaseObjectSchema metadata contract separate from core schema specialization. Historical evidence citations and current materialization file bindings require different filesystem guarantees; a structured citation is not execution evidence. No separate memory promotion was performed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
