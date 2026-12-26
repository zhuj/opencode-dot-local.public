---
id: PG-20261020-1446-layout-config-yaml-09cc7880-f38f-47eb-8fb7-fd10b49e3903
title: "Move the source layout to .local/.structree and add the local config.yaml override layer"
stub: layout-config-yaml
created: 2026-10-20-1446
updated: 2026-10-20T14:46:49.207Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Move the source layout to .local/.structree and add the local config.yaml override layer

> **One-liner:** Move authoritative objects and derived state under `.local/.structree/`, and let a local YAML file override any configuration value.

## 1. Overview

**Problem / Motivation:** The user asked to keep objects in `.local/.structree/objects`, keep the database in `.local/.structree/.cache`, and create `.local/.structree/config.yaml` that the code reads when it exists and that overwrites the default configuration, including the model and its dimensions. The user also required zero data migration.

**Approach:** Move the built-in default paths, add a YAML override layer to `loadConfig`, repoint the shipped configurations and documentation, and keep the CLI subprocess surfaces hermetic against the repository's own local file.

**Expected Outcome:** A source root at `.local/.structree/objects`, a derived index and model cache under `.local/.structree/.cache/`, a working `.local/.structree/config.yaml` override layer, and unchanged existing object data.

## 2. Context & Background

Two decisions were taken by the user before implementation: the local YAML file wins over both the built-in defaults and any `--config` file, and the new paths become the library's built-in defaults rather than only this repository's configuration files. The standing limits still apply: no real OpenCode tests, no browser tools, no dependency changes, no network, no commits.

## 3. Goals & Objectives

- [x] The source root and the derived cache live under `.local/.structree/`.
- [x] `.local/.structree/config.yaml` is read automatically and overrides configuration values.
- [x] Existing object data is left exactly where it was.

## 4. Acceptance Criteria

- [x] AC1: `defaultConfig` selects `.local/.structree/objects` and `.local/.structree/.cache/index.sqlite`, and the shipped JSON configurations select the same paths.
- [x] AC2: `loadConfig` reads `.local/.structree/config.yaml` when it exists and its values override the defaults and the `--config` file, proven against a scratch project.
- [x] AC3: The repository's CLI subprocess tests and stdio smoke cannot be influenced by the repository's own local configuration file.
- [x] AC4: `bun run check` and `bun run smoke:build` pass.
- [x] AC5: The legacy `objects/` directory still holds its ten sample objects, unmigrated and untouched.

## 5. Scope

**In scope:** `src/lib/config.ts`, `src/lib/index.ts`, `test/config.test.ts`, `test/cli.test.ts`, `test/mcp-repair-filesystem.test.ts`, `scripts/smoke-stdio.py`, `object-mcp.config.json`, `examples/fulltext.config.json`, `examples/openai.config.json`, `README.md`, `docs/configuration.md`, `.local/.structree/config.yaml`, and this record.

**Out of scope:** Moving or deleting existing object data, global OpenCode configuration, dependency or lockfile changes, model downloads, commits, and pushes.

## 6. Plan & Phases

1. Parent established the layering contract from the current configuration module and the two user decisions.
2. Three lanes ran in parallel with disjoint write scopes: the configuration module and its tests, the hermetic CLI subprocess surfaces, and the configuration files with documentation.
3. Parent reconciled the diffs, corrected one merge rule, replaced formatter churn in the Python script, fixed one test that assumed the old default root, and ran the full gate.

## 7. Detailed Checklist

- [x] Establish the layering contract and the two open decisions.
- [x] Implement the configuration module, the hermetic subprocess surfaces, and the configuration files with documentation.
- [x] Reconcile, correct, and verify.

## 8. Blockers & Risks

No blocker. Two deviations needed parent correction: the merge dropped a provider-less `embeddings` block from the JSON layer, and one test relied on the old default root instead of pinning its own.

## 9. Decisions Log

The YAML layer resolves its paths against the working directory while a `--config` file keeps resolving against its own directory, so each layer is resolved before the merge and `defineConfig` validates the merged result once. A `disabled` provider owns no provider-specific fields, so model and dimension values from another layer are dropped instead of failing schema validation; this keeps the MCP server usable in a working copy whose local file names a model.

## 10. Environment & Setup

Linux x64, Bun 1.4.3, Python 3. `bun run check` ran Biome over 103 files, `tsc --noEmit`, 320 passing tests with two opt-in ONNX skips, 2308 assertions across 322 tests in 24 files, and the stdio smoke. `bun run smoke:build` bundled 59 modules and repeated the smoke against `dist/cli.js`. A scratch project under the platform temporary directory proved the override precedence and the resolution bases.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261020-1446 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### 2026-10-20 — Reconciliation and Verification

**Lanes landed:** the configuration module and its tests, the hermetic CLI subprocess surfaces, and the configuration files with documentation.

**Parent corrections:** reverted formatter churn in `scripts/smoke-stdio.py` and re-applied only its semantic changes; restored the `OBJECT_MCP_CLI` override that the revert had removed with the uncommitted setup work; restored a provider-less `embeddings` block from the JSON layer in the merge; pinned `root` in `test/mcp-repair-filesystem.test.ts`, which had relied on the old default root.

**Gate:** `bun run check` passed with 320 tests, 2 skips, 0 failures; `bun run smoke:build` bundled 59 modules and passed the smoke against the bundle. The built CLI resolves `root` to `.local/.structree/objects` and the database to `.local/.structree/.cache/index.sqlite`.

**Override proof:** a scratch project whose JSON configuration disabled embeddings and whose local `config.yaml` named `provider: onnx`, a local model path, and `dimensions: 512` resolved to provider `onnx`, that model path resolved against the project root, dimensions `512`, and the JSON layer's `root`, `sqlite.path`, and `search` section preserved.

**Data:** the legacy `objects/` directory still holds its ten sample objects; nothing was moved or deleted.


### 2026-10-20T14:46:49.207Z — completed

Layout moved to .local/.structree and the local config.yaml override layer implemented and documented; full gate and build smoke green; no data migrated; legacy objects and .object-mcp leftovers await the owner decision

## 12. Report

Completed. The layout now lives under `.local/.structree/`, the local YAML override layer is implemented and documented, and no existing data was migrated. `bun run check` and `bun run smoke:build` are green. What remains is the owner's decision on the legacy `objects/` and `.object-mcp/` leftovers and on committing the working tree.

## 13. Lessons Learned

Two reusable findings: an environment write hook reformats Python files with ruff on every write, so a formatting-only revert does not survive a subsequent edit; and a test that relied on a built-in default path silently changed meaning when that default moved, which is why the sibling tests pin their root explicitly.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
