---
id: PG-20261218-2306-dependency-refresh-6b8fa4b5-bb26-49f3-ace4-2827c181a800
title: "Refresh compatible dependencies on main"
stub: dependency-refresh
created: 2026-12-18T23:06:02.805Z
updated: 2026-12-18T23:13:57.954Z
status: blocked
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Refresh compatible dependencies on main

> Refresh compatible dependency pins and verify the locked install.

## 1. Overview

`bun outdated` identified 24 direct packages with newer public releases. Evaluated 21 same-major candidates and retained 20 exact-pin upgrades.

## 2. Context & Background

Baseline: `116c883`. Earlier refresh: [December 6 dependency update](2026-12-06-1335-dependency-update-2026-12-06.md). Preserve unrelated ArchiMate and local review changes.

## 3. Goals & Objectives

- [x] Update compatible exact versions and regenerate `bun.lock`.

## 4. Acceptance Criteria

- [x] Frozen install, installed-version readback, typecheck, static gates and editor build pass.
- [!] Focused tests and stdio smoke are not fully green due to baseline MCP inventory assertions (see Blockers & Risks).

## 5. Scope

Patch/minor updates only. Defer Inversify and Mermaid majors, the Biome formatter change, and Playwright (browser verification not authorized). No runtime upgrade, new direct dependency, commit or push.

## 6. Plan & Phases

Compare registry versions and peers, update exact pins, regenerate and install the lockfile, run focused gates, and compare failures with the original lock.

## 7. Detailed Checklist

- [x] Update 20 direct pins, keeping GLSP, MCP and Tiptap version families aligned.
- [x] Verify frozen install, installed versions, typecheck, static gates and compiled editor.
- [x] Compare the three MCP test failures with the previous lock; all reproduce identically.

## 8. Blockers & Risks

The three MCP tests and stdio smoke have fixed tool-count assertions that do not match `116c883` even with its original lockfile. Follow-up owner: repository maintainers; unblock by approving a scoped inventory assertion repair and rerunning both gates. Source: `src/__tests__/mcp.test.ts:335,437,472` and `scripts/smoke-stdio.py:140`. No browser or full suite was run.

## 9. Decisions Log

- Kept `@biomejs/biome` at 2.6.10: 2.6.11 reports 22 formatting errors on untouched source; defer to a dedicated formatting update.
- Kept `inversify` at 6.2.2 and `mermaid` at 12.4.1 (latest releases within their current majors).
- Kept `playwright-core` at 1.65.2; browser checks require separate approval.

## 10. Environment & Setup

Linux, Bun 1.4.5, baseline `116c883`; logs and the isolated baseline are under `../../.tmp/`. The only changes outside local progress are `package.json`, `bun.lock` and `docs/glsp/THIRD_PARTY_NOTICES.md`.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-12-18T23:06:02.805Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### 2026-12-18 — Dependency update and verification

- `bun install --lockfile-only --ignore-scripts`, `bun install --frozen-lockfile --ignore-scripts`, `bun outdated`, and `git diff --check` exited 0. All direct installed versions matched their manifest pins; 20 differ from `116c883`. Logs: `deps-lock-final-2026-12-18.log`, `deps-frozen-final-2026-12-18.log`, `deps-outdated-final-2026-12-18.log`.
- `bun run typecheck`, `bun run biome:check`, `bun run check:schemas`, and `bun run check:skills` all exited 0. Built official editor assets and server entry points through `buildEditor` in `.tmp/deps-editor-build.wKYYGu` without running a browser.
- `bun test src/__tests__/mcp.test.ts src/__tests__/structree-object-mcp.test.ts src/__tests__/schemas.test.ts src/object-fields/__tests__/object-fields-schema.test.ts src/diagrams/__tests__/glsp-creation.test.ts src/diagrams/__tests__/http.test.ts src/diagrams/__tests__/embedded-content-api.test.ts src/diagrams/__tests__/markdown-ui-state.test.ts src/lib/vault/__tests__/watch-symlinks.test.ts --timeout 120000`: exit 1, 121 pass / 3 fail. The three failures were tool-count expectations in `mcp.test.ts`. Log: `deps-tests-2026-12-18.log`.
- `bun run smoke`: exit 1 at the same assertion with both dependency sets (397 vs 373), verified in the current checkout and archived baseline `.tmp/deps-baseline.K8sBAE`. Logs: `deps-smoke-2026-12-18.log`, `deps-baseline-smoke-2026-12-18.log`.
- Baseline: `bun test src/__tests__/mcp.test.ts --timeout 120000` at archived `116c883` with its original frozen lock: exit 1, 25 pass / 3 fail. Same test names, lines and observed counts: 244 vs 242, 245 vs 243, 244 vs 242. Log: `deps-baseline-mcp-2026-12-18.log`.


### 2026-12-18T23:13:57.954Z — blocked

20 dependency pins updated; install, build and static gates pass. Existing MCP inventory assertions reproduced on baseline block all-green verification.

## 12. Report

Updated 20 direct exact pins and the lockfile; latest major Inversify and Mermaid releases, the Biome formatter change, and Playwright remain deferred. Frozen install, typechecking, static checks and the editor build passed. Focused tests had 121 passes and three failures identical to baseline; stdio smoke also reproduced its baseline failure. No regression was detected by the checks run, but the existing MCP inventory assertions keep the gates red. Nothing was committed or pushed.

## 13. Lessons Learned

No new memory entry. This record owns the task-specific versions and evidence.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
