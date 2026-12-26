---
id: PG-20261031-2048-structured-object-fields-70382b03-3601-414c-be0a-f3e82bef27fc
title: "Keep Metadata Opaque And Promote Structured Object Fields"
stub: structured-object-fields
created: 2026-10-31-2048
updated: 2026-10-31T21:23:52.550Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Keep Metadata Opaque And Promote Structured Object Fields

> **One-liner:** Restore opaque JSON metadata and put typed decision, binding, evidence and review data in optional top-level application fields.

## 1. Overview

**Problem / Motivation:**

User explicitly rejected reserved metadata structures: "next: do not restrict metadata for structree objects (keep metadata general purpose for all objects) - create new fields in certain obj schemas instead".

**Approach:**

Restore the generic metadata schema on all types, move the structured data to optional top-level fields, rename focused tools to objects_fields_get/update, and read materialized bindings from top-level fileBindings only. Keep application-specific field schemas/profiles outside src/lib.

**Expected Outcome:**

Opaque legacy metadata survives unchanged, including values named decision/fileBindings/evidences/reviews. New fields validate independently. No automatic data migration or fallback. Generic65/application67/CLI73 tool counts remain stable with new focused tool names.

## 2. Context & Background

Add only relevant constraints, related work and source links.

## 3. Goals & Objectives

- [x] Preserve metadata as general-purpose JSON while providing explicit typed fields.

## 4. Acceptance Criteria

- [x] AC1: All 12 types accept arbitrary JSON-compatible metadata under formerly reserved keys; missing top-level fields remain valid.
- [x] AC2: All 12 types accept optional top-level fileBindings/evidences/reviews; only ADRs accept decision, with strict nested validation.
- [x] AC3: objects_fields_get/update operate only on supported top-level fields and preserve the entire metadata map and existing revision/body safeguards.
- [x] AC4: Materialization uses only top-level fileBindings, ignores legacy metadata bindings, and retains current-file confinement/publish checks.
- [x] AC5: Generic library stays domain-independent, and docs/skill reflect field locations, renamed tools, compatibility and snapshot consequences.

## 5. Scope

**In scope:**

Application schemas/types/tool names, generic binding-input location, affected fixtures/tests/smoke, docs and project skill. Parent owns docs, AGENTS.md, progress and final validation; original implementer owns source/tests/smoke.

**Out of scope:**

Live-record migration, automatic promotion/deletion of metadata, real snapshot regeneration, configuration/dependency changes, browser/real OpenCode/model tests, staging or commits.

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

- [x] Reconcile implementer source/tools/materialization handoff and example fixture.
- [x] Update application docs and continuous-capture skill for opaque metadata and top-level fields.
- [x] Complete fresh full validation.
- [x] Reconcile independent review.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

Confirmed applicability after parent question: user chose optional top-level fileBindings/evidences/reviews on all 12 schemas and optional decision only on ADRs. Parent announced focused tool rename and no automatic metadata promotion. Canonical generic binding projection reads top-level fileBindings, with no metadata fallback, so arbitrary metadata values cannot cause binding-validation errors. Legacy attachments cease to appear in fresh derived bindings unless explicitly reauthored; this compatibility consequence is documented, not hidden by a dual interpretation.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261031-2048 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### Accepted Contract And Dispatch

Continued implementer ses_e6cd46466ffe1R5EFRo42saued under quality-fast/schema-api-migration/openai gpt-6.1-sol xhigh. Explicit TDD contract covers opaque metadata, top-level validation, partial/checksum/repair behavior, unchanged library separation and top-level materialization. Parent inspected current schema overrides and generic validation/publish binding call sites; documented the accepted contract in docs/object-fields.md and updated README, core-schema/materialization/library guides and the Structree skill. Source implementation remains in progress and API names will be reconciled on handoff.

### Implementation And Validation Checkpoint

Implementer reported initial RED29 failures for the contract/binding-location selection, then GREEN46 tests, and wider focused260pass across29files. Parent inspected source field schemas,focused tool get/update/preservation implementation,application base/ADR registry,exports,materialization header lookup/publish recheck and tests. Application code is now src/object-fields with ObjectFieldsDefinition.fieldsProfile and ObjectFields/ADRObjectFields plus ObjectDecision/ObjectEvidence/ObjectReview schemas/types. Focused API is objects_fields_get/update; old aliases removed.

Parent fixed the dependent examples/materialization/fixture.ts to author/emit root fileBindings; generated tests2pass11assertions. First fresh fullcheck: Biome315files and typecheck passed; suite1025pass2skip1fail (1028tests117files6133assertions,106.02s). Failure was preexisting json-repair-schema.test.ts asserting every project field required. Parent corrected it to assert exactly fileBindings/evidences/reviews optional, all original fields required. Focused repair-schema12pass139assertions. A fresh fullcheck is running to close the failed gate; no failure hidden or safety assertion weakened.

Build passed: CLI/recovery/repair/cache-worker bundles and generic single-module model bundle/declarations. Skill validator passed; read-only local-link check4skillfiles9links and495mainlines passed. Scoped gitdiff whitespace check passed. Independent read-only reviewer ses_e6cbc7d47ffer7ovMmuMhJF5ZX is reviewing the accepted source correction and parent fixture/test changes.

Connected MCP discovery still advertises the old objects_metadata_get/update contract, so source changes are NOT yet the running connected API. No host restart/configuration mutation or live record migration was performed. Skill guidance requires discovery and reporting this mismatch rather than writing through old metadata semantics. Generated real-vault snapshots are not regenerated; legacy metadata bindings remain opaque and do not become root bindings automatically.

### Fresh Final Verification

`env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` passed after the optionality assertion correction: Biome315files nofixes,TypeScript check passed,1026tests passed2optionalONNXskips0fail,6140assertions,1028tests117files106.39s. Python stdio smoke passed all73tools,materialization,CRUD/search,lexicalexcerpt,relaxedarguments,EOFshutdown and crashedlockrecovery. `bun run build` also passed all four CLI/worker bundles and generic dependency-free model bundle/declarations. No production source changed after these results. Independent review remains pending before closing the task.

### Independent Review Reconciled

Reviewer ses_e6cbc7d47ffer7ovMmuMhJF5ZX returned a consolidated approval with zero actionable findings. Initial parent-visible response described only the final assertion correction; parent requested explicit original-migration coverage rather than inferring approval. Follow-up confirms schemas/types/12-type applicability,opaque metadata,focused tools/guards,registry/exports/generic-library separation,bindings confinement/publication,fingerprint/fixtures,docs/skill and final assertion were all statically reviewed. Reviewer executed no tests/builds and clearly attributes final runtime evidence to the parent. No source correction was required after review.


### 2026-10-31T21:23:52.550Z — completed

Opaque metadata and optional top level fields implemented. Fresh checks and build passed. Review approved. No stored record migration or connected server reload.

## 12. Report

Completed the approved source/tool/schema correction, with all five acceptance criteria supported by fresh full checks,focused regression coverage and scoped independent review. Final check1026pass2optionalONNXskip0fail; Biome/typecheck/73toolstdio smoke and build passed. Skill structure/local links/main-size and scoped whitespace checks passed. Stored records were not migrated,metadata was not promoted,real generated snapshots were not regenerated,no host configuration or real OpenCode/browser/model tests ran,and no staging/commit operation was performed. Connected MCP inventory still exposes the prior metadata API and requires a host/server reload to use the new fields API; this runtime rollout was not performed or claimed.

## 13. Lessons Learned

Treat the general-purpose metadata map as opaque at every boundary,not only schema validation. Materialization must consume the canonical explicit binding field rather than retaining a metadata fallback that silently reserves a key. Moving optional fields also requires updating schema-introspection assertions and synthetic policy examples,without weakening existing confinement,requiredness or coverage assertions. No separate memory promotion was performed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
