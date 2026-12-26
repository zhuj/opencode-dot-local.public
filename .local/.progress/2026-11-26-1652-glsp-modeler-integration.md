---
id: PG-20261126-1652-glsp-modeler-integration-6c9e2dc9-6269-47be-8f8d-d4d18431bd21
title: "Integrate GLSP Modeler into dot-local"
stub: glsp-modeler-integration
created: 2026-11-26T16:52:15.955Z
updated: 2026-11-26T20:07:52.320Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Integrate GLSP Modeler into dot-local

> **One-liner:** Replace dot-local's visual editor with GLSP Modeler and integrate its storage, typed projections, and commands with dot-local.

## 1. Overview

**Problem / Motivation:** GLSP Modeler vendors dot-local; the two editor and MCP implementations should not remain separate.

**Approach:** Port the existing GLSP modeler, rebind its native semantic records to this project's schemas and guarded sources, and register diagram operations in the existing MCP server.

**Expected Outcome:** The current branch builds and runs one GLSP editor, and the editor and MCP observe the same authoritative records and diagram layouts.

## 2. Context & Background

Working branch `feat/glsp`, starting at `d6bdc1b`. Import from `/home/projector/projects/glsp-modeler`, which has no `.git` metadata. Existing changes to skills and the generated graph report are outside scope. No browser tools or real OpenCode tests are approved.

## 3. Goals & Objectives

- [x] Reuse GLSP Modeler within dot-local without keeping a second editor runtime or MCP server. Protocol checks passed; browser rendering was not tested.

## 4. Acceptance Criteria

- [x] AC1: The editor executable and assets use Eclipse GLSP; final `smoke:editor` passed 4 HTTP/WebSocket tests. Browser rendering and gestures were not tested.
- [x] AC2: Diagram sources are confined under `.local/.diagram`. Supported new native-only stores use domain-owned paths; existing, mixed, and portable native stores retain their routes under the accepted compatibility policy. No user data was moved.
- [x] AC3: Typed and dynamic GLSP projections use the native database API; focused mounts, cross-owner edges, table filtering and name collisions passed.
- [x] AC4: Existing MCP serves typed, documented diagram tools beside native object/workflow tools; tests cover discovery, stale revisions, persistence, and omission in strict read-only mode. Final packaged smoke found 279 tools.
- [x] AC5: Reconciled all writers, inspected the combined change, and resolved the overall Astra review findings. Astra approved the final conflict-recovery patch.

## 5. Scope

**In scope:** GLSP editor replacement, subsystem-owned vocabulary and definitions, shared native source authority, diagram MCP, derived Studio tables, legacy compatibility, and local verification on `feat/glsp`.

**Out of scope:** Automatic data migration, forced mixed/portable storage conversion, real browser or OpenCode execution, and commit/publication.

## 6. Plan & Phases

1. Inventory and resolve source/cache compatibility (parent, read-only Astra consultation).
2. Port the GLSP runtime and build, then integrate storage and present the native MCP tools (separate import and MCP owners; parent owns the composition and shared source contract).
3. Review the combined result and run final focused checks (parent).

## 7. Detailed Checklist

- [x] Reconcile the GLSP import, native MCP implementation, and storage recommendation before final verification.

## 8. Blockers & Risks

GLSP's vendor bridge includes a custom `ProjectionFramework`; this project's native framework has no drop-in `SourceObservation` or `resyncLocalIndex` API. The storage integration must preserve source guards, native locking, and projection freshness without introducing a second vendor runtime.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-11-26T16:52:15.955Z — Started

**Done:** Created progress file.

**Next:** Inventory both projects and dispatch disjoint integration lanes.

### 2026-11-26 / Integration dispatched

**Done:** Inspected upstream workspace, local editor/build, native registry, MCP hosting, and upstream vendor bridge. Dispatched a read-only storage and cache boundary consultation on Astra (`ses_de73a160cffeo4HtRF7jvmg358`), GLSP source/build import (`ses_de738d824ffeh0UdEJB566440f`), and native MCP port (`ses_de737a420ffejiZjZque9fBioc`).

**Next:** Implement native host registration, then settle the storage adapter and current editor replacement with the import and architecture evidence.

### 2026-11-26 / Integrated on feat/glsp

**Done:** Reconciled the source/build, native MCP and managed-layout lanes. GLSP replaced the legacy editor and no longer imports vendored dot-local. Native sources use the guarded project facade; diagram projections use a dedicated Studio database with the native Table API. The initial focused integrated run in `.tmp/glsp-integrated-tests.log` passed 52 tests (exit 0). Dispatched read-only Astra final review (`ses_de704755bffeb4mo1BtErsw3SU`).

**Limitations:** Existing vaults and mixed writable file adapter setups retain existing data layout. No browser verification authorized. Native archive/delete can make stored diagram places orphaned; projection reports them rather than rewriting the source or pretending cross-store locking.

**Next:** Run the settled type, lint, build, protocol and targeted regression gates; reconcile review and record outstanding gaps.


### 2026-11-26T20:07:52.320Z — completed

Unified GLSP implementation verified on feat/glsp. Independent Astra review approved the final repair; full-suite and final scoped evidence are recorded separately.

## 12. Report

Direct checks on `feat/glsp` at dirty base `d6bdc1b`:

- `bun run typecheck`, `bun run biome:check`, `bun run check:skills`, and `bun run build` exited 0. Logs: `.tmp/glsp-final-{typecheck,biome,skills,build}.log`.
- Focused `bun test --timeout 60000` across host, diagram, MCP, native task guards, layout, file adapters, and library boundary: 120 passed, 0 failed (exit 0), `.tmp/glsp-final-tests.log`.
- `OBJECT_MCP_CLI="$PWD/dist/cli.js" bun run smoke` exited 0; 273 tools and existing stdio compatibility checks passed, `.tmp/glsp-final-stdio.log`.
- `bun run smoke:editor` exited 0; rebuilt GLSP and passed 4 HTTP/WebSocket tests, `.tmp/glsp-final-editor-smoke.log`.
- Post-suite shutdown regression reproduced a leaked Studio repository after closing the lazy MCP service (1 fail, `.tmp/glsp-shutdown-red.log`). The same focused host test then passed with its regression assertion (2 pass, `.tmp/glsp-shutdown-green.log`). Re-ran build, type checks, lint and built stdio smoke on the repaired tree.
- Independent final review is pending. Full suite and browser checks have not been run.

### 2026-11-26 / Review findings repaired; unification design requested

- Astra's initial overall review requested changes. Added child directory admission, explicit legacy trust, model-bound Studio reads, native SQLite/coordination collision checks, and owned-path journal recovery. View writes now refuse to discard hidden placements, including `@all`. Added storage-scoped source tools and enabled layout initialization through the public application framework. Astra is independently rechecking the repairs.
- Post-repair build, type check, Biome and built stdio smoke exited 0; stdio lists 279 tools. Focused post-repair run: 128 passed, 0 failed across 13 files. Logs: `.tmp/glsp-post-review-{build,typecheck,biome,stdio,tests}.log`.
- Unresolved: fresh mixed-file and portable layout, non-writing browser viewer, and compiled browser acceptance. No browser tooling was authorized or used.
- User requested a design for `src/subsystems/{name}` with canonical schemas/storage/MCP and `src/subsystems/base`, plus `src/diagrams` for the reusable GLSP presentation and presentation tools. Read-only design dispatched to Astra (`ses_de6e6a810ffeJPXJyaq1hIZW57`); no code moves or migrations authorized by that design request.
- Astra returned a design: keep one modular dot-local application, derive active diagram/source/MCP schemas from the mounted native definitions, keep model-only vocabulary semantic and separate from presentation, and prove parity with a `work_item` vertical slice. No working-tree code changed for this proposal. Pending decision: whether new additional models borrow the project scope by default; existing isolated models must retain theirs.

### 2026-11-26 / Re-review preservation repairs

- Re-review found authored YAML key loss, reuse of hidden relationship IDs, and pathname-based journal publication. Repaired those in the current integration; no architecture moves. Diagram saves patch the authored YAML rather than persisting effective runtime settings. Retained source IDs conflict on reuse. Diagram leases and journals hold confined directory descriptors; native confined writes publish and clean up each source, and the filesystem modeler fails closed without descriptor support.
- Current checks: `bun run typecheck`, `bun run biome:check`, `git diff --check`, `bun run build`, and built stdio smoke exited 0 (279 tools). Focused affected tests: 44 passed across 8 files, including manifest preservation, hidden relationship restoration, and journal replacement. Evidence: `.tmp/glsp-preservation-{typecheck,build,stdio,tests}.log`.
- The latest repairs were tested directly but have not been independently re-reviewed. Browser acceptance, browser read-only mode, and fully split storage on fresh mixed/portable hosts remain open. Do not treat the earlier 128-test run as rerun after these repairs.

### 2026-11-26 / Unification implementation authorized

- User approved implementing Astra's proposed subsystem and diagram layout. Keep branch `feat/glsp`, public MCP names/aliases, historical profile pins, authored data paths and existing child scope. No browser or OpenCode execution, commits, or data migrations authorized.
- Independent initial writes: mechanical presentation move to `src/diagrams` (`ses_de6d28d5fffeaAtWQhChL5fRe1`), live native Effect catalog (`ses_de6d23ef0ffeqZy8eCBQwkj5rl`), and file adapters under Memory/Progress (`ses_de6d1f8ddffe9F0gagZ7LkysL7`). Parent owns integration, shared semantics, runtime scope and final verification.
- Acceptance: domain modules do not import presentation; mounted native definitions drive source forms, relation ports and typed tables while historical pins still load; semantic-only notations have no phantom native vaults; prove a native dependency write updates source graph and search while a view move preserves source bytes. New model scope defaults and old-model compatibility need separate tests.

### 2026-11-26 / Unified working tree and verification

- Reconciled the diagram and file-adapter moves, live source catalog, semantic vocabulary extractions, and project-scope writers. GLSP presentation is under `src/diagrams`, app binding under `src/app`, and each extracted vocabulary is owned by its subsystem. Wire aliases and tool names remain. The browser bundle build checks for host-only imports.
- `bun run typecheck`, `bun run biome:check`, `bun run check:skills`, `bun run build` and built CLI stdio smoke all exited 0. The stdio smoke advertised 279 tools. Integrated focused tests passed 118/118 across 19 files; the separate moved-adapter focused run passed 108/108. Evidence: `.tmp/unification-{typecheck,biome,build,stdio,focused-tests}.log` and the adapter worker's exact command/report.
- Work-item vertical slice established guarded relation write, graph projection, FTS, typed Studio query, stale token rejection, and view-only geometry that preserves native Markdown bytes. A separate mounted custom type excised the historical type whitelist. Scope tests cover shared vs. isolated records, old unmarked models, restart and cleanup.
- `bun run smoke:editor` exited 0: 4 protocol tests with no browser tooling. Moved the shared application record schema under `base` with its old import re-export; 16 focused schema/catalog/boundary tests exited 0. Fixed the moved Memory test's relative canonical help URL. TypeScript, Biome and `git diff --check` then all exited 0.
- Read-only Astra integrated review is in progress, session `ses_de704755bffeb4mo1BtErsw3SU`. `bun test --timeout 60000` is running with output retained in `.tmp/unification-full-tests.log`. The pre-existing dirty tree deleted two skill references still named by unrelated contract tests. No browser test or migration. Keep active pending review and repairs.
- The first broader test attempt timed out at the outer 240-second limit and surfaced a stale progress file-adapter dependency path and missing old SAFe reference. Redirected ownership checks, relocated the SAFe tool contract to its domain docs, and pointed the task contract at the replacement reference already present in the tree. Targeted rerun evidence is retained in `.tmp/unification-domain-owners.log`.

### 2026-11-26 / Integrated review follow-up

- Astra requested changes: refuse isolated SAFe copies that would detach native records; keep mounted definitions visible through historical profile pins; put the one-way SAFe presentation mapping into the live model; resolve retirement by native schema ownership; prevent Studio SQL name collisions; and pair browser model/profile tokens. Two bounded repair lanes are tracked by their existing sessions. The optional suggestion to expand storage status is not required.
- SAFe copy uses mounted raw profiles where provided and rejects unsafe copies before destination allocation. The failing mounted copy test reproduced the original success; the guarded refusal and successful isolated copy of a modeled-only source now both pass (`.tmp/unification-safe-copy-{red,final}.log`).
- The ownership/reference rerun passed 15/15 (`.tmp/unification-domain-owners.log`). The Studio/browser lane reported four focused cases passing; settle both writer lanes before final checks and Astra re-review.
- Both repair writers are reconciled. The mount lane's 15 focused tests passed; the Studio/profile tests passed again in the parent. The custom-to-native SAFe relation was reproduced and now appears with its port only when the native endpoint is available. Regenerated declarations via `bun run typecheck`; both TypeScript stages, Biome and diff check passed.
- Final Astra re-review requested in `ses_de704755bffeb4mo1BtErsw3SU`. Final stdio and GLSP smoke and an isolated-worker full suite (`bun test --parallel=4 --dots --timeout 60000`, `.tmp/unification-final-suite.log`) are running.
- Final `bun run smoke:build` and `bun run smoke:editor` exited 0; packaged stdio listed 279 tools and HTTP/GLSP passed four cases. `bun run check:skills` and `git diff --check` exited 0. Final focused integration: 43 passed, 0 failed in 10 files (`.tmp/unification-final-targeted.log`). The isolated-worker full suite and independent re-review are pending.
- Full isolated-worker suite completed with exit 0: 1,890 passed, 2 skipped, 0 failed across 225 files (`.tmp/unification-final-suite.log`). This supersedes the incomplete initial full-suite attempt. Independent re-review is the remaining gate.
- Astra closed five of six original findings and traced a remaining snapshot/profile mismatch after a browser conflict response. The same client-fix owner is handling it. After reconciliation, re-run the client regression, type/build and protocol checks; request a narrow final review of the remaining path.
- The browser-only follow-up now installs a matched profile and snapshot before rebasing a 409, preserves a competing observed snapshot, and refreshes acknowledgement profiles only when composition inputs change. Writer reconciled and last path sent to Astra for clearance. Final scoped verification on this follow-up passed 11 focused tests, both TypeScript stages, Biome, `smoke:editor` build plus 4 protocol tests, and `git diff --check`. The passing 1,890-test full run precedes only this browser-only revision; it was not repeated.
- Astra returned APPROVE on the last remaining finding, with no new blockers in the scoped patch. The full-suite counts and the final focused revalidation are separate evidence. No browser or real OpenCode run, data migration, stage, commit, or publication.

## 13. Lessons Learned

Project one observed native source revision into diagrams and search without copying its authority. When snapshot and profile are separate transport responses, validate the revision and checksum together before installing the pair or rebasing writes.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
