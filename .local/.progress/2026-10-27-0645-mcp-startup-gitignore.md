---
id: PG-20261027-0645-mcp-startup-gitignore-dd4d12da-ce29-4d0b-8d76-7b706eb2d9fd
title: "Create missing Structree gitignore during MCP startup"
stub: mcp-startup-gitignore
created: 2026-10-27-0645
updated: 2026-10-27T06:50:56.335Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Create missing Structree gitignore during MCP startup

> **One-liner:** Track progress for Create missing Structree gitignore during MCP startup.

## 1. Overview

**Problem / Motivation:**
User requested a missing `.local/.structree/.gitignore` be created at startup, ignoring cache contents and `objects/.object-mcp-lock.sqlite*`.

**Approach:**
Extend only validated serve bootstrap with exclusive `writeFile(..., {flag: "wx"})`. Ignore only EEXIST, preserve all existing files/entries, propagate other failures. Include both requested cache/ and current default .cache/ without moving storage.

**Expected Outcome:**
Fresh state receives the three anchored ignore patterns; existing custom/empty gitignore bytes are never replaced/appended. Non-serve diagnosis/recovery behavior remains unchanged.

## 2. Context & Background

Baseline `1a30573`. Parent inspected actual CLI startup/default layout and tests through CodeGraph before dispatch. Terra medium session `ses_e83e490c3fferh8wPOLoeQSjm0` owned only CLI and startup tests; parent owns documentation/progress and independent validation. Prior commit/push permission is not reused for this change.

## 3. Goals & Objectives

- [✓] Create the startup gitignore safely only if absent.

## 4. Acceptance Criteria

- [✓] Generated file contains /cache/, /.cache/ and /objects/.object-mcp-lock.sqlite* with trailing newlines; real git check-ignore confirms nested caches and lock sidecars ignored, ordinary object Markdown visible.
- [✓] Exclusive creation avoids existence-check races; custom/empty files and existing symlink/directory entries remain unchanged; only EEXIST is suppressed.
- [✓] Parent focused tests, typecheck/build and diff checks pass; no actual project gitignore mutation or automatic commit/push.

## 5. Scope

**In scope:**
Serve bootstrap, focused startup regressions and public startup documentation.

**Out of scope:**
Appending/repairing an existing gitignore, moving cache paths, modifying repository-root ignore rules, configuration/permission/dependency changes, live host tests, commits/pushes.

## 6. Plan & Phases

1. Inspect and delegate precise implementation to Terra medium.
2. Independently inspect patch and execute focused regression/type/build checks.
3. Record scope/evidence, update docs and close this task.

## 7. Detailed Checklist

- [✓] Inspect startup and fixed ignore requirements.
- [✓] Review source/test artifacts and parent-run affected checks.
- [✓] Update documentation and record verification.

## 8. Blockers & Risks

No remaining blocker. Non-EEXIST error propagation is source-inspected, not fault-injected. Existing symlink/directory at .gitignore is deliberately preserved rather than silently repaired; therefore an existing unusable ignore entry is not a promise of effective Git filtering.

## 9. Decisions Log

- Exact rules: /cache/, /.cache/, /objects/.object-mcp-lock.sqlite*. The dot-cache rule covers the actual current default as well as the owner's explicitly named cache directory.
- No existing gitignore is appended or replaced, even if empty. No actual repository-local state file is written just to demonstrate behavior; only synthetic fixtures.
- Existing read-only/non-serve contracts and cache directory access policy remain unchanged.

## 10. Environment & Setup

Bun 1.4.4; unique platform tmpdir/mkdtemp fixtures with TMPDIR="$PWD/.tmp/current", canonical child cwd and owned cleanup. Git ignore checks run only in an isolated synthetic repository with global/system excludes disabled. No model/network or real OpenCode host operation.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261027-0645 — Started

**Done:** Created progress file.

**Implementation:** Parent inspected actual source/test diff. Exclusive write follows state mkdir before config loading and catches only narrowed EEXIST. Worker reports initial RED 8 pass/2 fail; parent does not claim observing that earlier run independently.

**Parent verification:** `TMPDIR="$PWD/.tmp/current" bun test test/mcp-startup-directory.test.ts test/cli.test.ts test/resilient-cli.test.ts test/doctor-cli.test.ts test/recovery-cli.test.ts`: **42 passed, zero failed, 373 assertions across five files**. Worker count369 is not substituted for the parent result. `bun run typecheck` and `bun run build` exit0; all four executable entries and model/declarations emitted. Documentation updated; scoped whitespace check before closure. No full-suite claim.


### 2026-10-27T06:50:56.335Z — completed

Serve exclusively creates a missing state gitignore with cache and lock exclusions; existing entries preserved; parent 42 focused tests, typecheck, build and diff checks pass; not committed or pushed.

## 12. Report

Implemented missing-file startup ignore rules and verified exact Git matching plus existing-entry preservation. Parent42 focused tests, typecheck and build passed. Changes are uncommitted/unpushed; no actual project-state gitignore or OpenCode host was modified/run. Non-EEXIST fault injection was not performed; propagation is explicit in the inspected source.

## 13. Lessons Learned

Use exclusive creation rather than read/existence-check then overwrite for user-owned bootstrap files. Public recovery documentation owns the resulting contract; no duplicate durable memory needed.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
