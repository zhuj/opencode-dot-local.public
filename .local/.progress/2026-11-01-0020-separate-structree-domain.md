---
id: PG-20261101-0020-separate-structree-domain-04d7d377-1ed5-44c0-bab8-4e8eb96378cf
title: "Separate Structree And Memory Domain Modules"
stub: separate-structree-domain
created: 2026-11-01-0020
updated: 2026-11-01T00:38:29.586Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Separate Structree And Memory Domain Modules

> **One-liner:** Make the application root compose separate Structree and memory domains while preserving public behavior.

## 1. Overview

**Problem / Motivation:**

The owner requested moving Structree-specific code and schemas under `src/structree`, leaving common plugin MCP/registry wiring at the root to import both domains.

**Approach:**

Extract Structree schemas, twelve registrations and ADR-aware specialized tools. Retain shared object fields and a common base outside both domains; memory must not import Structree. Keep the package schema facade and root convenience exports.

**Expected Outcome:**

Thirteen default registrations and the existing 70/76/82 generic/application/CLI tool inventories remain unchanged, with canonical domain ownership evident from source and regression tests.

## 2. Context & Background

The preceding memory integration is verified but uncommitted: 1,057 passing tests, two optional ONNX skips, passing lint/typecheck, 82-tool stdio smoke, build and static review. Preserve this work. CodeGraph autosync remains disabled; inspect current source directly without indexing.

## 3. Goals & Objectives

- [x] Separate domain ownership without changing storage, schema or MCP behavior.

## 4. Acceptance Criteria

- [x] AC1: Structree concrete schemas, relation declarations and specialized registration have canonical owners under src/structree.
- [x] AC2: Root MCP and registry compose both domains; memory and common fields do not depend on Structree modules.
- [x] AC3: Public aggregate exports, exact tool inventories, schema contracts and guarded write behavior remain covered.
- [x] AC4: Focused regressions, full project check, build and scoped review pass; current source documentation matches.

## 5. Scope

**In scope:**

Source relocation, shared-base dependency correction, application composition, import/call-site updates, boundary regressions and current documentation.

**Out of scope:**

Dependency/config changes, legacy record migration, snapshot regeneration, new domain features, real OpenCode/browser/model tests, commits and unrelated cleanup.

## 6. Plan & Phases

Backend specialist owns source/tests/examples and focused validation. Parent owns documentation, artifact reconciliation, independent review and the final full gate/build.

## 7. Detailed Checklist

- [x] Inspect domain ownership and common-base dependencies.
- [x] Relocate domain code and update all source consumers with focused regressions.
- [x] Reconcile artifacts, update documentation and verify integration.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Treat `src/sructree/schemas` as a typo for `src/structree/schemas`. Shared file bindings/evidence/review fields are not Structree-specific because memory also uses them. Move ADR-only decision definitions and their interpreting adapter into Structree; do not make memory import the Structree base or an aggregate barrel that includes it.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261101-0020 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### Implementation And Parent Verification

Backend moved eight concrete schema modules, ADR-only decision schemas/types, twelve Structree definitions/relations and the specialized field adapter under `src/structree`. The common application base is now `src/base-schema.ts`; memory and Structree import it directly. Root schema exports are a pure aggregate. Root registry/MCP compose both domains without duplicate field-tool registration. Shared field definitions are profile-generic; only the Structree adapter interprets the ADR profile.

The specialist observed four failing ownership tests before the move, then 208 passing focused tests with 2,148 assertions across 21 files. Parent inspected the resulting registries, shared base, decision schema, specialized adapter, public barrels and boundary tests. A textual comparison against HEAD confirmed all eight concrete schema modules retain exact non-import declarations. The test-recorded thirteen-definition schema/registration fingerprint remains unchanged. An attempted TypeScript compiler AST comparison was unavailable because the installed native compiler package lacks createPrinter; no AST-comparison success is claimed.

Fresh parent `env -u OBJECT_MCP_ONNX_TEST_CONFIG bun run check` exited zero: Biome checked 339 files, typecheck passed, 1,061 tests passed with two existing optional ONNX skips and zero failures, with 7,078 assertions across 125 files. Python stdio smoke passed the exact 82-tool inventory, materialization, CRUD/search, lexical excerpts, relaxed arguments, EOF shutdown and crashed-lock recovery. Fresh `bun run build` passed four application/worker entry points from 152 modules plus the single-module generic model and declarations. `git diff --check` passed.

Parent updated README and current library/core-schema/object-field/memory documentation. Consolidated independent static review approved the entire refactor and documentation with zero critical, required, optional or nit findings. The prior uncommitted memory integration remains preserved; no configuration, dependency, legacy record, model, browser, OpenCode or commit operation was introduced.


### 2026-11-01T00:38:29.586Z — completed

Separated Structree domain and shared composition. 1061 tests pass with 2 optional skips. Lint typecheck 82 tool smoke build and consolidated review pass. Schema contracts unchanged and no commit.

## 12. Report

Completed the requested ownership separation. Structree-specific code is canonical under src/structree; root registry and MCP compose Structree and memory, while the common base/fields and generic library remain independent. Existing wire schemas, registration order, tool inventories and storage contracts are preserved. All acceptance criteria are supported by the focused and full checks above and the consolidated review. Changes remain unstaged and uncommitted; no legacy record migration or running-host reload was performed.

## 13. Lessons Learned

Shared application base fields must remain outside both domains to avoid making memory depend on Structree merely because Structree existed first. Aggregate public barrels are composition surfaces, not dependencies for domain-internal code. No separate memory promotion was performed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
