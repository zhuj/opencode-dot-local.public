---
name: project-memory-scenario-spec
description: >
  Specification for the project-memory skill's tool surface, enforced by
  dot-local MCP tools. Covers retrieval, creation, refresh, diagnostics,
  and index repair. No standalone helper remains.
---

# Project Memory — Tool Contract Specification

> **Scope:** the dot-local `memory_files_*` MCP tools serving the configured
> `memoryFiles` root (default `.local/.memory/`). The legacy helper
> `scripts/project-memory.mjs` was removed; its contract is not preserved.

## Scenarios

| # | Scenario | Tool surface | Expected outcome |
|---|----------|--------------|------------------|
| S1 | Inspect source or indexed overview | `memory_files_read({ id })` or `({ path })`; `memory_files_list({ status?, recordsOnly?, limit?, offset?, categories?, tags? })`; `memory_files_context({ id?, statuses?, maxRecords?, maxBytes? })` | Exact read returns Markdown `content`, `checksum` and `truncated` without a cache. ID lookup requires complete discovery and a unique match. List uses `status` (array), context uses `statuses` for the multi-record view and has no `recordsOnly`. |
| S2 | Search | `memory_files_search({ query, mode?, categories?, status?, tags?, recordsOnly?, limit?, allowLexicalFallback? })` | Fulltext defaults to literal AND tokens with BM25. An unpopulated index gives `FILE_INDEX_NOT_READY` except a confirmed empty fulltext source. Semantic/hybrid require provider and coverage; permitted fallback reports `effectiveMode: "fulltext"`, `degraded: true` and `degradedReason`; provider or inference errors can still fail. List/search revalidate returned candidates; check `staleDropped`. |
| S3 | Create entry | `memory_files_create({ path, title, summary, … })` | Writes one draft by default; scaffold and topic indexes may be created before publication. Returns `id`, `path` and source `routing`; no arbitrary `body` and no cache refresh. Re-read any uncertain publication. |
| S4 | Refresh indexes | `memory_files_refresh({ embeddings? })` | Reconciles marked `recent` at the root and `entries` in existing folder indexes. A partial scan preserves those blocks; missing or malformed routes are reported, not repaired. `indexRefreshed`/`routing` are separate from `cache`/`cacheError`. Embedding work is opt-in; the default reconciles lexical cache. |
| S5 | Diagnose | `memory_files_doctor({ policy? })` and `memory_files_index_status({})` | Doctor reports source diagnostics only; advisory downgrades severities without repairing or completing a partial scan. Index status reports lexical/embedding readiness without initializing the provider or running inference, but can create normal-host cache state. |
| S6 | Verify change or recover | `memory_files_set_status({ id, to, expectedChecksum })` or coordinated edit, then exact read | Do not replay a saved transition after an index failure. Reconcile the source and routes before retrying only missing work. Refresh separately when authorized and check both layers. |
| S7 | Strict read-only | Advertised source reads and diagnostics | No cache writes; search and source/cache mutators are not advertised. Do not substitute a direct edit or initialize a store. |

## Invariants

- Source is authoritative; the separate derived cache (default `.local/.cache/memory-files.sqlite`) is rebuildable. Normal indexed reads may open or create it. A stale or bounded result is not exhaustive.
- Every folder owns `index.md`; missing indexes are repairable and never hide files.
- Refresh owns the `<!-- project-memory:entries:start/end -->` and `<!-- project-memory:recent:start/end -->` blocks. Current refresh does not generate relation graphs; authored diagrams remain outside its blocks.
- Authored text outside generated blocks is never rewritten.
- `recordsOnly: true` selects `valid && !note && !ambiguous` before list pagination or search ranking. Use a separate `status: ["active"]` filter for potentially current guidance, then verify the evidence and scope.
- `queue/` and other classified notes are not guidance, even when `valid: true` and `status: "active"`. Inspect `documentKind`, `valid`, `ambiguous` and issues.
- A file's stable PM ID is never regenerated; moving a file updates indexes, not IDs.
- `.locks/memory-refresh.lock` is a cooperative single-writer lock; never force-removed by age/PID alone.
- A missing folder index is a routing gap, not an absence signal.

## Verification

- The file-adapter fixtures are under `src/subsystems/memory/files/__tests__/`. For authorized unit/integration verification: `bun test src/subsystems/memory/files`.
- `python3 scripts/smoke-stdio.py` (full stdio handshake).

---

These commands are the verification procedure; a dated contract edit alone is
not evidence that they were executed successfully.
