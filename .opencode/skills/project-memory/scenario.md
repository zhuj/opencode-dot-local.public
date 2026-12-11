---
name: project-memory-scenario-spec
description: >
  Specification for the project-memory skill's tool surface, enforced by
  dot-local MCP tools. Covers retrieval, creation, refresh, diagnostics,
  and index repair. No standalone helper remains.
---

# Project Memory — Tool Contract Specification

> **Scope:** the dot-local `memory_files_*` MCP tools serving the project
> memory tree at `.local/.memory/`. The legacy helper
> `scripts/project-memory.mjs` was removed; its contract is not preserved.

## Scenarios

| # | Scenario | Tool surface | Expected outcome |
|---|----------|--------------|------------------|
| S1 | Start or inspect | `memory_files_context`, `memory_files_list`, `memory_files_read` | Lists/returns bounded entries; reads revalidate against source, `staleDropped` reports drift |
| S2 | Search | `memory_files_search({ query, mode?, categories?, status?, tags?, limit? })` | `fulltext` works everywhere; `semantic`/`hybrid` report `effectiveMode` + `degraded: true` when unavailable or `CAPABILITY_UNAVAILABLE` error without fallback |
| S3 | Create entry | `memory_files_create({ path, title, summary, … })` | Writes one record atomically; creates missing topic dirs; updates nearest index; rejects paths with zero or multiple category segments |
| S4 | Refresh indexes | `memory_files_refresh` | Regenerates marked `entries:start/end` and `recent:start/end` blocks in each index, preserving authored prose; reconciles derived FTS/vector cache |
| S5 | Diagnose | `memory_files_doctor` | `strict` policy reports missing folders, invalid metadata, duplicates, ambiguous IDs; `advisory` downgrades to warnings |
| S6 | Hand-edited entry, stale indexes | edit the file, `memory_files_refresh` | Marked blocks regenerated; authored prose preserved; `memory_files_doctor` re-checked |
| S7 | Strict read-only | tools registered, `writers` refuse | Source readers create nothing; indexed search and mutating tools are absent from the advertised inventory; calling an omitted tool is an unknown-tool error |

## Invariants

- Source (`.local/.memory/`) is authoritative; the derived cache (`.local/.cache/memory-files.sqlite`) is rebuildable and disposable.
- Every folder owns `index.md`; missing indexes are repairable and never hide files.
- Refresh owns the `<!-- project-memory:entries:start/end -->` and `<!-- project-memory:recent:start/end -->` blocks. Current refresh does not generate relation graphs; authored diagrams remain outside its blocks.
- Authored text outside generated blocks is never rewritten.
- Drafts and invalid entries remain discoverable; only valid `active` entries are current guidance.
- `queue/` notes are untriaged; they appear with `valid: false` and are not guidance.
- A file's stable PM ID is never regenerated; moving a file updates indexes, not IDs.
- `.locks/memory-refresh.lock` is a cooperative single-writer lock; never force-removed by age/PID alone.
- A missing folder index is a routing gap, not an absence signal.

## Verification

- `bun test src/subsystems/memory-files` (unit/integration).
- `python3 scripts/smoke-stdio.py` (full stdio handshake).

---

These commands are the verification procedure; a dated contract edit alone is
not evidence that they were executed successfully.
