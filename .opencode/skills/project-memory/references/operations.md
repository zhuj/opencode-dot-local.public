# Memory Operations

All operations below are served by dot-local MCP tools; no standalone Node helper is required. The filesystem at `.local/.memory` remains authoritative; the tools are a safe convenience layer.

## Read-only audit

Use `memory_files_context`, `memory_files_list` and `memory_files_read` for source reads. `memory_files_search` is indexed retrieval on a normal host; strict-read-only hosts omit it. Normal indexed reads may create or update the derived cache; use strict-read-only mode or direct file reads when all writes are prohibited. An absent source store stays absent. No-init or read-only scope prohibits `memory_files_start`, `memory_files_create`, `memory_files_set_status` and `memory_files_refresh`. `memory_files_doctor` remains available for diagnosis without source mutation. `policy: "advisory"` downgrades repairable findings to warnings; unsafe paths, invalid required metadata, ambiguous IDs, incomplete scans and failed locks or writes remain hard errors. Readability does not imply valid active guidance.

## Approved write

Before writing, find the existing owner of the claim and verify current evidence. One entry gets one category segment and a path such as `backend/architecture/auth/request-routing.md` or `lessons/20260905-120000-cache-key.md`. Use `memory_files_create` with `{ path, title, summary }` for a new draft. Timestamp event paths yourself; don't duplicate an existing topic or regenerate an ID on a move. Required metadata is `id`, `title`, `category`, `status`, `created`, `updated`, `summary`, `scope`, `tags`, `confidence`. Use block sequences for nonempty YAML lists. Keep evidence and its limits in the body; don't store secrets or logs.

All mutations share `.local/.memory/.locks/memory-refresh.lock`. Manual edits must follow the ownership-safe protocol in [concurrency](concurrency.md), including rereading latest content under the lock, atomic replacement and owner-checked release. Don't run server mutators while holding a manual lock. Then call `memory_files_refresh`. Refresh updates marked routing blocks in existing indexes without overwriting authored prose. Repair missing indexes or marker pairs before refreshing. If `memory_files_create` saved a record but refresh failed, preserve its path and ID, resolve the cause, then refresh and check. The file remains discoverable; don't recreate or delete it.

## Hand-edited recovery and partial outcomes

There is no automatic repair tool. Repair by editing the offending file directly (respecting the metadata contract in [templates](templates.md)), then re-run `memory_files_refresh` and `memory_files_doctor`. If a create or transition saved the record but the subsequent refresh failed, keep the saved file and its ID; resolve the cause, then refresh and diagnose. Never `create` again to paper over a partial outcome; the entry remains discoverable. Never remove an abandoned lock based on age or PID alone. Coordinate with the owner and follow [concurrency](concurrency.md) before a deliberate release. At task end, update affected current-state entries and related decisions, refresh/check when writes are allowed, and say what changed or why no durable memory was written. Use [grooming](grooming.md) only when navigation or stale guidance warrants it; preserve record history during grooming.
