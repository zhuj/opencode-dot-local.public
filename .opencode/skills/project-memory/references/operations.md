# Memory Operations

These are file-backed PM operations, not structured memory operations. The configured `memoryFiles` source root is authoritative. Check availability first; the presence of `.local/.memory` alone does not establish ownership or permission. No standalone Node helper is required.

## Read-only audit

Prefer `memory_files_read` with exactly one of `id` or memory-relative `path`,
or `memory_files_context` with `id`. These bypass the cache; ID lookup requires
complete source discovery and a unique match. Before an edit, use an exact read,
check `truncated` and take the latest checksum.

Normal indexed list, search, context without an ID and index-status inspection
may open or create cache state. A cold index blocks list, multi-record context
and search with `FILE_INDEX_NOT_READY` unless a complete scan confirms an empty
source (search: fulltext only). The error means unavailable discovery, not
absence. Use source reads or an existing authorized strict-read-only profile
for no-write work; never switch profiles to bypass a restriction.

An absent store stays absent during inspection. No-init scope forbids scaffold
setup, including implicit setup by `memory_files_create`. No-write scope also
forbids status changes and refresh. `memory_files_doctor({ policy? })` diagnoses
sources without mutation. Default `"strict"` reports errors; `"advisory"`
downgrades all findings. Check `scanComplete` and diagnostic codes even when
`complete` is true. On a partial scan `missingIndexCount` is `null`; on a
complete scan the count is exact, but `missingIndexPaths` is bounded.

## Approved write

Before writing, find the existing owner and verify current evidence.
`memory_files_start({})` is for explicitly authorized scaffold setup; inspect
`created`, `root` and `indexCreated`, and verify the intended paths. An existing
root index can mean `created: false` even if missing category scaffolds were added.
Use `memory_files_create({ path, title, summary })` for a new draft. It runs
scaffold setup first and cannot accept a body. Timestamp event paths yourself
and author one category segment, such as `backend/architecture/auth/request-routing.md`
or `lessons/20260905-120000-cache-key.md`. Preserve IDs across moves. Follow the
[authoring conventions](templates.md#metadata-contract); parser `valid` does
not check every convention. Keep evidence and limits in the body, not secrets or logs.

Record writes and source-index updates use the configured store’s
`.locks/memory-refresh.lock`; coordinate scaffold creation separately. Follow
[concurrency](concurrency.md): reread under the lock, replace atomically and
release only your own lock. Never invoke MCP mutators while holding it. After
an authorized manual edit, release before `memory_files_refresh({})`. Refresh
updates the root recent block and each folder’s entries block in existing
`index.md` files, then separately reconciles the derived cache. Add missing
indexes or repair marker pairs explicitly; refresh reports but does not create
missing routes. An incomplete source scan leaves source index blocks unchanged.

## Hand-edited recovery and partial outcomes

After an uncertain create or transition, read the intended path/ID first.
`PUBLISH_UNCONFIRMED`, `ROUTING_REFRESH_FAILED` or lock-release trouble can
accompany a saved record. Preserve the identity; never recreate or repeat an
already applied transition. On `STALE_STATE`, reread, recompare and obtain a
fresh checksum before any retry.

Resolve scan, lock or route issues under the coordinated protocol, release any
manual lock, refresh if authorized and diagnose again. Check `indexRefreshed`,
`routing.complete`, `routing.issues` and any `routing.lockReleaseError`;
separately check `cache.complete`, `cache.mode`, coverage/issues, or
`cacheError`. Cache reconciliation can succeed despite incomplete routing. A
cache error does not roll back routing or the record. Verify the saved source
and its intended status independently of cache visibility.

At close, compare affected guidance with current evidence, revise only when
warranted and authorized, and report exactly what was saved or remains pending.
Use [grooming](grooming.md) only when navigation or stale guidance warrants it;
preserve record history.
