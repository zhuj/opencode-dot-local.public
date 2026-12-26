---
id: PG-20261031-2323-project-memory-object-schemas-3aca9461-73a4-4dd9-b27a-c49931441499
title: "Model Project Memory Objects And Specialized MCP Tools"
stub: project-memory-object-schemas
created: 2026-10-31-2323
updated: 2026-11-01T00:15:40.761Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Model Project Memory Objects And Specialized MCP Tools

> **One-liner:** Integrate skill-derived memory objects and specialized MCP workflows without coupling the reusable library to the memory domain.

## 1. Overview

**Problem / Motivation:**

The owner requested schemas derived from the project-memory skill under `src/memory/schemas`, specialized tools under `src/memory`, and integration into the current project.

**Approach:**

Register one `memory` object type with twelve category-specific schemas derived from the existing application base. Reuse ordinary guarded CRUD, storage, indexing and relation infrastructure. Add memory context, filtered search, related navigation and explicit status changes at the application layer.

**Expected Outcome:**

The default registry and MCP server include memory; arbitrary metadata and the generic library boundary remain unchanged.

## 2. Context & Background

Authoritative extraction: `/home/projector/.config/opencode/skills/project-memory/references/templates.md` and `taxonomy.md`, `relationships.md`, `evidence.md`. Templates distinguish structured common attributes from category-specific Markdown sections. The source skill is not itself a legacy-vault import specification.

## 3. Goals & Objectives

- [x] Integrate memory knowledge records into the existing object framework.

## 4. Acceptance Criteria

- [x] AC1: All twelve categories validate against inherited base fields and memory attributes; arbitrary metadata remains opaque.
- [x] AC2: Default application registration includes memory CRUD and specialized workflows; custom hosts and generic library remain independent.
- [x] AC3: Context/search distinguish source validity, lifecycle, retirement, pagination and bounded results from factual verification.
- [x] AC4: Status edits preserve unrelated content and reject partial, mismatched or stale revisions without writing.
- [x] AC5: Focused regressions, full project check and build pass; documentation explains mappings and limitations.

## 5. Scope

**In scope:**

Application schemas, exports, registry composition, specialized memory MCP tools, regression tests and usage documentation.

**Out of scope:**

Legacy `.local/.memory` migration, model/cache setup, automatic freshness or truth inference, automatic relationship extraction/inverses, repairs, configuration changes, real OpenCode/browser tests and commits.

## 6. Plan & Phases

Read-only skill extraction completed. Backend specialist owns source/tests and focused validation. Parent owns documentation, source/diff reconciliation and final integrated checks.

## 7. Detailed Checklist

- [x] Extract authored attributes, categories, lifecycle and relation semantics.
- [x] Implement integrated schemas and specialized tools with focused regressions.
- [x] Reconcile implementation, document and run final checks.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

The skill specifies one shared entry contract and twelve category templates, not twelve independent storage models. Use one registered type so all eight cross-category ID relationships have a concrete target type.

Preserve inherited base attributes: map summary to description, created/updated to createdAt/updatedAt, review_after to reviewAfter, and skill tag lists to labels while retaining the base tags map. Category content and decision outcomes remain Markdown. Do not promote optional body provenance into required structured fields.

Use tracing-only relation kinds for supersedes, contradicts, relatedTo and constrains rather than inventing automatic propagation or lifecycle changes. Only valid active nonretired entries are current-guidance candidates; active investigations still express uncertainty.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261031-2323 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### Contract And Implementation Handoff

The owner explicitly clarified default-project integration. Explorer `ses_e6bb97149ffeGindnaqc2DY4UI` supplied a cited skill contract with no execution or writes. Backend `ses_e6bb54dceffeZRYJC1Nb80B55s` received the accepted mapping and owns only implementation source/tests; parent documentation ownership is separate. Existing CodeGraph autosync is disabled, so current source inspection uses direct reads without indexing.

### Integration And Initial Gates

The implementation is present under `src/memory` with twelve category schemas, one registered type, four specialized tools and ordinary generated CRUD. Parent inspected all new production modules, public exports, application composition, relation descriptors and preservation semantics. Default seeding includes an illustrative draft memory; the specialist recorded RED two failures followed by GREEN two passing seed tests with 82 assertions.

Owner selected `quality-cheap` for subsequent delegations. The already-running implementer continued unchanged; independent read-only reviewer `ses_e6ba28664ffeDAnb93yKI0JYxp` uses that preset's context-sensitive review route. No account or provider settings changed.

Initial `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` passed Biome (332 files) and typecheck, then reported 1052 passing tests, two optional model skips, and two stale test assumptions in 123 files. The CLI inventory omitted memory; the repair-shape inventory assumed all registrations were plain objects. Parent corrected the inventory and checked every union variant against its canonical wire schema without excluding the old types. Focused `bun test test/cli.test.ts test/json-repair-schema.test.ts` passed 23 tests with 412 assertions. Full check remains pending; its initial failure prevented smoke execution.

`bun run build` passed the four application/worker entry points and the single-module generic browser model plus declarations. No real vault seeding, resync, migration, OpenCode or browser execution occurred.


### 2026-11-01T00:15:40.761Z — completed

Integrated memory schemas and specialized MCP workflows. 1057 tests pass with 2 optional skips. Lint typecheck 82 tool smoke build and consolidated review pass. No migration host reload or commit.

## 12. Report

### 2026-11-01T00:08:32Z Candidate Recheck Correction

Read-only review identified one required fix: disappearance or duplicate identity between indexed search and the memory candidate recheck failed the whole query. Parent confirmed `FileStore.get` actually reports `NOT_FOUND` or `DUPLICATE_ID` for these cases; global `SCAN` failures remain errors. Bounded fixer added safe candidate diagnostics without refill, while preserving valid hits, original recovery metadata, and cancellation priority. RED reported seven passing and two failing tests; GREEN passed nine tests, then the same nine tests with 49 assertions passed after moving the three candidate-specific regressions into a separate file to meet the new-file size limit.

The next full gate stopped at typecheck before running tests: candidate storage needed the complete-or-partial `ReadObject` type, the source-recovery test fixture needed its contractual null generation, indexed fixtures lacked generations, and a canonical-schema equality assertion passed unknown data into an array-specific matcher. Parent corrected these typing issues without removing assertions, changing runtime filtering, or narrowing partial reads. The fresh full gate and consolidated review are pending. The README seed count and explicit materialization-fingerprint limitation are corrected. No performance optimization is claimed or required for this scoped feature.

### Final Parent Verification

On the current uncommitted integration, `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` exited zero: Biome checked 333 files without fixes, TypeScript passed, and 1,057 tests passed with two pre-existing optional ONNX skips, zero failures and 6,769 assertions across 124 files. The full Python stdio smoke passed its exact 82-tool inventory, materialization, CRUD/search, lexical excerpts, relaxed arguments, EOF shutdown and crashed-lock recovery paths.

Fresh `bun run build` also exited zero after all source fixes: four application/worker entry points bundled from 150 modules; the generic browser model remained one module and its declarations compiled. `git diff --check` passed. Source/schema/lifecycle/retrieval/MCP/export and boundary coverage establishes AC1 through AC5. The consolidated independent static review approved the entire integration and subsequent fixes: zero critical findings, zero required changes and zero nits. One nonblocking observation remains deferred: candidate rechecks can repeat memory-type scans, but no performance bottleneck has been measured. No live host reload, legacy-data migration, provider setup, model inference, browser or real OpenCode test was performed. Changes remain unstaged and uncommitted.

## 13. Lessons Learned

Discriminated category schemas require union-aware JSON-schema adaptation tests rather than dropping registered types from shared inventories. Candidate revalidation should distinguish expected per-candidate invalidation from global scan failures and cancellation, while preserving original recovery metadata. No separate memory promotion was performed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
