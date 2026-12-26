---
id: PG-20261218-2104-review-full-codebase-2f1a5191-7ff5-4886-971c-1d8cf57e2cc3
title: "Full codebase review (2026-12-07)"
stub: review-full-codebase
created: "2026-12-18T21:04:34Z"
updated: "2026-12-18T21:04:34Z"
status: completed
tags:
  - review
related: []
---

> Historical review dated 2026-12-07. The ID and timestamps record metadata registration on 2026-12-18, not the original review time. Completed refers to the audit only. The legacy path is retained for existing links.

# Full codebase review — 2026-12-07 (Astra, reconciled)

Scope: whole tree at main 96aedf2 + uncommitted voice feature (feat/agent-voice-control).
Astra counts: 2 Critical / 6 High / 9 Medium / 2 Low = 19. Parent spot-verified items 1–18 against source (all confirmed as described; 2, 6, 7, 10 scenario-dependent on budget/fault conditions as Astra stated).

## Critical
1. **Divergent writer locks between default entry points** — `loadDefaultConfig` spreads defaultConfig (incl. root/sqlite.path) into defineConfig; lib/config.ts:277 interprets presence as custom layout and deletes lockPath; defineConfig({}) retains .local/.object-mcp-lock.sqlite; filesystem.ts:200 falls back to in-vault lock. Two hosts can hold "exclusive" locks on same vault. Fix: derive lock from actual overrides, not default-expanded fields; contention test both entry points.
2. **Partial scan authorizes ambiguous update/delete** — getScannedObject (lib/filesystem.ts:68, parent's LIB-07 follow-up) returns found before complete check; feeds update():405, delete():441, mutations.ts:331. Fix: complete identity evidence required for ID-based mutation (reads stay qualified); test visible record + omitted duplicate untouched.

## High
3. **Event streams outlive credential** — agent-api stream admission-only check; renewal rotates token without retiring streams. Fix: bind streams to credential generation+expiry, close on invalidation.
4. **Loopback check is textual** — server/api.ts:194 `^127\.` accepts 127.evil.com-style hostnames; network.ts allows hostnames. Fix: admit actual loopback address at shared boundary / verify bound address.
5. **Idle host bootstrap returns expired token** — token clock starts at host creation; code regeneration doesn't mint fresh session; exchange 200s with expired token (immediate 403s). Fix: mint fresh session on exchange when expired; test exchange + protected request after idle lifetime.
6. **Published-but-unconfirmed stage reported as never saved** — owned-stage.ts links/renames before identity check, removeOwnedName, parent.sync; later failure rejects whole op; adapters only set savedRecord on full success. Fix: tri-state outcome (not published / published / published-unconfirmed) with reconciliation info.
7. **Git automation discards prepared index after uncertain ref update** — git-sync.ts update-ref timeout/failure leaves refUpdated=false; finally unlinks prepared index despite branch possibly advanced. Fix: re-read ref, reconcile old/intended tips before cleanup.
8. **Passthrough sections disable strict validation globally** — src/config.ts passthrough → lib/config.ts:284 excess policy "ignore" for whole decode; misspelled writes.checksumGuard silently defaults false. Fix: extract app sections, strict-decode library remainder, reattach.

## Medium
9. File-adapter lock acquisition: identity stat after cleanup block (progress lifecycle ~282) leaks lock on stat failure; release defaults mayRemove=true when identity absent (322-339). Fix: capture identity inside cleanup protection; require positive ownership evidence.
10. Tasks/SAFe inventory pagination invents unreadable-source error: limit shrinks with remaining budget (inventory.ts:133) while cursor pins original page size (source-access/list.ts:194 CURSOR_MISMATCH). Fix: preserve/omit cursor page limit, enforce budget on returned rows.
11. Sample-model recovery by display name "Sample model" (main.ts:7186) can modify user model; success toast on optimistic submit not durable receipt (7321). Fix: retained creation ID + committed-vs-queued distinction.
12. Recorder stale stop event can settle newer capture (shared chunks/stopResolve read before session check). Fix: per-capture state objects.
13. Clipboard fallback claims success without awaiting (agent-workspace.ts:3231). Fix: await, announce only on success, retain transcript in reviewable UI on failure.
14. Cloud fallback disclosure suppresses earlier external attempts when a later http provider wins (attemptedExternalLabels.includes(winner) hides whole list). Fix: list earlier attempts individually.
15. Embeddings response parsed unbounded before validation (openai.ts:226). Fix: streamed byte cap derived from batch/dimensions.
16. smoke-stdio.py timeouts don't bound partial frames / stderr EOF (readline block). Fix: deadline-bounded complete-frame read.
17. CI gate gaps: editor-smoke workflow not full gate; package.json explicit client list omits recorder tests. Fix: core-integrity required suite + select recorder tests.
18. (Low) Library-boundary test doesn't resolve #diagram/* alias (no current violations).
19. (Low) Voice design non-goals contradict http provider adoption (docs/agent-voice-control.md:18 vs :46).

## Status
Review only — no fixes applied. Awaiting user direction on fix order/scope.
Prior voice-diff Astra findings (3 critical) were fixed and verified in prior session; items 12–14 are new refinements still open.
