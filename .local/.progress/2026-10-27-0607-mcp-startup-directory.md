---
id: PG-20261027-0607-mcp-startup-directory-05060b27-19cd-4241-831f-f60716c45cb0
title: "Create the default local state layout at MCP startup"
stub: mcp-startup-directory
created: 2026-10-27-0607
updated: 2026-10-27T06:13:50.614Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Create the default local state layout at MCP startup

> **One-liner:** Track progress for Create the default local state layout at MCP startup.

## 1. Overview

**Problem / Motivation:**
User: "make sure mcp creates .local/.structree at the start". Current committed resilient serve opens the source first and fails for a fresh default layout.

**Approach:**
Create the application state directory during validated serve startup before loading configuration. Create only the selected exact built-in objects root before resilient runtime opening; preserve custom-root and read-only behavior. Terra medium owns src/cli.ts and the new focused test; parent inspects actual artifacts and validates.

**Expected Outcome:**
Fresh default-layout MCP initialization succeeds, existing bytes survive restart, custom missing roots are not created, and non-serve read/diagnostic commands retain noncreating behavior.

## 2. Context & Background

Baseline `0a17404`, clean at task start. Parent inspected CLI main/config defaults/resilient runtime through CodeGraph. `.local/.structree` and its objects child are existing public default paths; no OpenCode configuration or registry/data migration is authorized.

## 3. Goals & Objectives

- [✓] Bootstrap the default state layout before MCP startup without broadening read-only or custom-root side effects.

## 4. Acceptance Criteria

- [✓] Valid serve creates the local state directory before config loading; default objects root is created only when selected exactly.
- [✓] Real isolated MCP tests verify initialization/EOF, preservation, optional-cache failure, custom-root refusal and noncreating invalid/help paths.
- [✓] Parent focused regression, typecheck/build, actual diff and documentation checks pass. No commit/push or actual OpenCode host execution performed.

## 5. Scope

**In scope:**
CLI serve startup, focused tests and public recovery-guide startup amendment.

**Out of scope:**
Arbitrary custom-root creation, read-only initializer changes, configuration writes, cache recovery activation, model preparation, source repair/migration, permissions, installs, live host testing, commits/pushes.

## 6. Plan & Phases

1. Inspect actual startup/default paths and delegate bounded Terra implementation.
2. Inspect patch/tests, run focused parent checks and rebuild configured bundle.
3. Update documentation and close the owning record; do not automatically commit/push.

## 7. Detailed Checklist

- [✓] Inspect startup and current defaults.
- [✓] Implement and inspect Terra source/test result.
- [✓] Verify focused behavior, typecheck/build and documentation.

## 8. Blockers & Risks

No outstanding blocker. Startup mkdir errors remain honest failures; this is not OS-permission bypass or recovery from broken static imports.

## 9. Decisions Log

- Confirmed scope: bootstrap application serve only, not generic library/read-only initialization.
- Default objects child is necessary for fresh default startup; custom missing roots remain refused rather than silently scaffolding arbitrary paths.
- Preserve existing files; no config.yaml is generated and no model preparation is added.

## 10. Environment & Setup

Bun 1.4.4. Tests use platform tmpdir/unique mkdtemp routed through TMPDIR="$PWD/.tmp/current", canonical child cwd and owned process/fixture cleanup. No real OpenCode tests or external model/network access.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261027-0607 — Started

**Done:** Created progress file.

**Delivered:** Terra `ses_e840768d5ffejmdWtRHWFBjLrk` changed src/cli.ts and new test/mcp-startup-directory.test.ts. Worker reports meaningful initial red (four pass/three fail) before correction. Parent read full actual CLI diff and 167-line fixture/test, then executed `TMPDIR="$PWD/.tmp/current" bun test test/mcp-startup-directory.test.ts test/resilient-cli.test.ts test/cli.test.ts test/recovery-cli.test.ts test/doctor-cli.test.ts`: **34 passed, zero failed, 321 assertions across five files**. Worker count 323 is not substituted for the actual parent count.

**Parent verification:** `bun run typecheck` exit 0; `bun run build` exit 0, all four executable bundles plus model JS/declarations. Updated docs/recovery.md to distinguish explicit serve bootstrap from noncreating library/doctor/recovery. No full-suite claim or actual host reload/test. Final whitespace/scope verification recorded before closure.


### 2026-10-27T06:13:50.614Z — completed

Serve bootstraps local state and the selected default objects root; parent 34 focused tests, typecheck, build and diff checks pass; custom roots and diagnosis remain noncreating.

## 12. Report

Implemented startup creation of `.local/.structree`, plus the exact default objects root when selected. Tests establish idempotent startup, exact existing-file preservation, optional-cache-failure availability and unchanged custom/read-only boundaries. Parent 34 focused tests, typecheck and build passed. No config creation, migration, model work, permission change, commit or push; actual OpenCode host startup not run.

## 13. Lessons Learned

Explicit application bootstrap and noncreating source-read initialization are separate responsibilities. Public recovery documentation owns this contract; no duplicate memory record is needed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
