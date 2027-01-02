---
id: PG-20261020-1350-opencode-mcp-setup-d455511f-61e0-4ca5-ae5c-adb095cdc580
title: "Build Object MCP and configure project-local OpenCode"
stub: opencode-mcp-setup
created: 2026-10-20-1350
updated: 2026-10-20T14:04:16.490Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Build Object MCP and configure project-local OpenCode

> **One-liner:** Build the CLI and configure a project-local OpenCode V2 MCP server without requiring a model download.

## 1. Overview

**Problem / Motivation:** The user requested: "build and create .opencode with mcp so that i can use the project in the opencode session".

**Approach:** Add a Bun-targeted CLI bundle with external dependencies, register it under OpenCode V2's `mcp.servers`, and reuse the existing isolated stdio smoke suite against the built artifact.

**Expected Outcome:** A built `dist/cli.js` and `.opencode/opencode.json` registering `structree`, with build/activation instructions and evidence from the actual built protocol endpoint.

## 2. Context & Background

Baseline is commit `96a3f93b54d9f03daddebcd080c92d81309b38e5`, the completed remediation follow-up to `ed94d404`. Its final gate passed with 308 tests, two optional ONNX skips, and stdio smoke checks. Before this task the repository had no build script, `dist/`, or `.opencode/`.

Official references inspected: [OpenCode V2 configuration](https://opencode.ai/v2/docs/config), [OpenCode V2 MCP servers](https://opencode.ai/v2/docs/mcp-servers), and Bun's bundler documentation through Context7 `/oven-sh/bun`.

## 3. Goals & Objectives

- [x] Make the project's built MCP CLI available through project-local OpenCode configuration.

## 4. Acceptance Criteria

- [x] AC1: `bun run build` produces a runnable Bun CLI in `dist/cli.js`, with dependencies external and generated output ignored.
- [x] AC2: `.opencode/opencode.json` uses the documented V2 local-server shape and points to the built artifact and full-text configuration.
- [x] AC3: The built CLI passes the existing isolated MCP handshake, catalog, CRUD/search, EOF-shutdown, and lock-recovery smoke checks.
- [x] AC4: The ordinary project checks remain green, and no global config, source objects, dependency versions, or OpenCode runtime are changed.
- [x] AC5: README states how to build, activate the server, and rebuild after source edits; it distinguishes disk setup from untested live OpenCode activation.

## 5. Scope

**In scope:** `package.json`, `.gitignore`, `.opencode/opencode.json`, `scripts/smoke-stdio.py`, README guidance, generated `dist/`, and this local progress record.

**Out of scope:** Global OpenCode configuration, real OpenCode tests or CLI commands, host restarts, model downloads, dependency/lockfile changes, changes to runtime source or existing object configuration, source-data seeding, commits, and pushes.

## 6. Plan & Phases

1. Parent establishes the config and build contract from current files and official documentation.
2. Fixer implements the bounded artifact/configuration change and validates the built smoke path.
3. Parent reconciles the diff, verifies the final config and affected checks, and reports activation steps and limits.

## 7. Detailed Checklist

- [x] Inspect build support and confirm the V2 MCP configuration contract.
- [x] Implement and build the CLI and project-local MCP configuration (fixer session `ses_ea66a9b0affeAqrWLTpCgDj54f`).
- [x] Verify final artifacts and checks, then document activation and remaining limits (parent).

## 8. Blockers & Risks

No blocker identified. Native packages must stay external to the JS bundle. Running the built server with the real repository config would create derived state, so runtime verification uses isolated temporary vaults instead. Live OpenCode attachment is intentionally not tested under the standing no-real-OpenCode-tests rule.

## 9. Decisions Log

Use the existing `examples/fulltext.config.json`, which disables embeddings and resolves `../objects` and `../.object-mcp/index.sqlite` relative to that config. This avoids an unapproved model download and leaves the default ONNX config unchanged. The parent announced this assumption before implementation.

OpenCode V2 uses `mcp.servers`, not V1's server names directly below `mcp`; `cwd` resolves relative to the workspace. Use server name `structree`, command arguments rather than a shell string, and no extra permission grants.

Leave dependencies external with Bun's `--packages=external`; this is not a standalone executable. Keep the ordinary source smoke gate, and add a separate built-artifact smoke path.

## 10. Environment & Setup

Linux x64, Bun 1.4.3, Python 3, installed pinned dependencies. Planned checks: `bun run build`, built CLI `--help`, `bun run smoke:build`, `bun run check`, JSON/path checks for `.opencode/opencode.json`, and final Git diff/status. No LSP capability is available; use Codegraph and dedicated file tools.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261020-1350 — Started

**Done:** Inspected current package scripts and CLI, confirmed official V2 config syntax and Bun external-package build flags, and dispatched the sole writer with disjoint ownership from this parent record.

**Next:** Reconcile the fixer's final artifacts, then run or reuse valid evidence for the final build/config/stdio claims.

### 2026-10-20 — Parent Verification and Review Handoff

**Verified artifacts:** Read the complete versioned diff and new `.opencode/opencode.json`. Changes are limited to the five authorized files. The Python diff adds only the entry-point environment override and uses it for both serving and recovery sync. No assertions were weakened. Generated `dist/cli.js` is 286,715 bytes and ignored by Git.

**Fresh checks:** From the repository root, `bun run check` exited 0: Biome checked 103 files, TypeScript passed, 308 tests passed with two pre-existing optional ONNX skips and zero failures, 2277 assertions across 310 tests in 24 files; source stdio smoke passed. `bun run smoke:build` exited 0: 59 modules bundled, then the same isolated stdio smoke passed against `dist/cli.js`, including the 64-tool catalog and lock recovery. The parent inspected each complete command output.

**Configuration checks:** JSON parsing, documented V2 field shape, workspace-relative working directory, command targets, disabled embeddings and config-relative data paths passed. Built `--help` exited 0. `git diff --check` passed. Git status has only `.gitignore`, README, package scripts, smoke script, and new `.opencode/opencode.json` changes; no source/lockfile/data changes.

**Limitations:** No OpenCode process, real client session, or ONNX inference was launched. The setup is built and configured on disk, not claimed connected to the current agent. The bundle requires Bun and installed packages. CLI help retains its source-path example because runtime source is unchanged.

**Next:** Single-tier read-only review by `ses_ea6629a2fffe0eTYp0JO2qKizL` covers only the five setup files. Parent will reconcile that report and close the task without rerunning unchanged successful gates.

### 2026-10-20 — Review Reconciled

Reviewer `ses_ea6629a2fffe0eTYp0JO2qKizL` inspected all five files plus the full-text config and TypeScript config, and returned APPROVE with no findings. Review was static and made no writes. Parent acceptance rests on the inspected diff, documented V2 contract, and fresh runtime results above, not solely the review verdict. No implementation or test inputs changed after those checks, so their results remain valid; the only subsequent writes are this ignored progress record.


### 2026-10-20T14:04:16.490Z — completed

Built and configured the project local structree MCP server; ordinary and bundled smoke checks passed; static review approved; live OpenCode connection not tested; changes uncommitted

## 12. Report

Completed the authorized build and project-local MCP setup. `dist/cli.js` is built and ignored; `.opencode/opencode.json` registers `structree` using the model-free full-text config. Reproducible commands are `bun run build` and `bun run smoke:build`. Existing `start`, `smoke`, and `check` behavior is preserved.

Parent verification passed: full ordinary gate (308 pass, two optional skips, no failures), source and built stdio smoke including 64 tools, built help, JSON/command/data-path checks, ignored-output check, and Git whitespace check. Single-tier read-only review approved without findings.

Activation is manual: open or reload this repository in OpenCode V2, then use `/mcps` to check `structree`. Rebuild and reconnect after source changes. Live OpenCode connection and real ONNX inference were not tested. Bun and installed `node_modules` remain required; this is not a standalone executable. MCP writes target authoritative repository `objects/`, not disposable cache data. No seed or model download was performed. The five setup files remain uncommitted; no push occurred.

## 13. Lessons Learned

The same isolated protocol suite verifies source and bundle by switching one entry-point variable, avoiding separate tests with divergent assertions. Build/activation facts are documented in README; no additional project-memory entry was needed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
No material question blocks implementation. User explicitly authorized project-local OpenCode configuration. Fixer owns the five listed versioned files and generated bundle; parent owns final acceptance. No model override is selected under the host routing rule.
<!-- progress-tracking:interview:end -->
