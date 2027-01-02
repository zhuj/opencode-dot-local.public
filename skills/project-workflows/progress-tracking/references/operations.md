# Progress Operations

Use the connected dot-local MCP tools and their advertised argument schemas. The call patterns below use values from the trusted project and actual tool results. They are not CLI commands or write probes. For routine status and installation checks, use context, source list, or a full record read as appropriate.

## Discover and resume

- **Known ID, short preview:** `progress_files_context({ id, maxBytes: 8192 })` reads source without a cache. Use the actual ID. The excerpt is in `records[0].body`, with `status` and `truncated`. In this mode `statuses` and `maxRecords` do not apply.
- **A few items in flight:** `progress_files_context({ maxRecords: 5, maxBytes: 32768 })` defaults to active and blocked. Use it without an ID only when the cache is already known ready, or the host is strict-read-only and reads sources directly. It has no `mode: "source"` argument. If cache readiness is unknown, or the call reports `FILE_INDEX_NOT_READY`, use source-mode list and request ID-specific excerpts as needed. Do not refresh just to get an overview.
- **Limits:** Context returns at most 16 KiB of source per record. Check `omitted`, `truncated`, and record validity before drawing conclusions. An excerpt is useful for a preview; use a full read for actual resumption, edits, or lifecycle changes.

For discovery, start with `progress_files_list({ mode: "source", limit: 10 })`. Use `statuses: ["active", "blocked"]` only when listing in-flight work; omit status, priority, and tag filters when checking for an existing owner before creation. Page with `offset` until the returned `total` is covered. Inspect `sourcePresent`, `scanComplete`, `scanTruncated`, `scanIssueCount`, and the selected row's `valid` and `ambiguous` flags. Each page is a fresh observation; reconcile changes or gaps before writing. A result is not proof of absence if coverage was incomplete. A complete scan with `sourcePresent: false` does not require pre-initializing the store.

Use `progress_files_read({ id })` with an actual ID from `progress_files_list` or a create receipt. Alternatively use `progress_files_read({ path })` with the returned path relative to the progress root, without prepending `.local/.progress/`. Never supply both. Path reads can diagnose an issue but do not prove ID uniqueness or valid metadata. Require `truncated: false` before resuming or editing; if truncated, use `bytes` and `returnedBytes` to choose a larger `maxBytes` within the live schema and configured limit. `expectedChecksum` checks only that read; omit it when seeking the latest revision. Record a dated resume entry only when work actually resumes.

## Create and checkpoint

For authorized new work only, the minimal call is `progress_files_create({ title, routing: "source" })`, with `title` set to the actual outcome. It creates the missing store and refuses overwrites. Save `id` and `path` from its receipt; never predict the timestamp or ID. Do not pass record-body fields to create.

If needed, send a root-level `stub` or a topic-relative `path` ending in a stub, never a full filesystem path. Use up to eight slash-separated segments, including the stub. Each segment is 1–64 lowercase ASCII letters, digits, or hyphens, and starts and ends alphanumeric. A final `.md` is optional. Omit both parameters to let the tool derive the stub from the title. Title, phase, and status note must be nonblank single-line values without `|`; optional `phase` and `statusNote` must be at most 120 UTF-16 code units after trimming. They appear in the starting Progress Log. Fill the [template](template.md) with [authorized body edits](record-maintenance.md#write-rules-for-records).

For an actual interview or attributable decision, call `progress_files_interview({ id, text })` with an existing record ID and nonblank text. Use `decision: true` only for a confirmed decision; an optional `interviewer` must be nonblank and single-line. If using `fields`, send an array of `{ name, value }` pairs with single-line strings and no `|` in names. Never include the managed start/end marker strings in `text` or `fields`, and skip the call if existing markers are unmatched, duplicated, or out of order. No `routing` argument is accepted. Check the block for duplicates before appending; ordinary work decisions go in the Decisions Log.

## Lifecycle and recovery

Read the real record immediately before changing state. Use the returned `id` and the YAML `status` from `content` (trimmed and lowercase) as `from`; the read result has no separate `status` field. The transition ID must be 1–128 ASCII letters, digits, or hyphens. Use only these pairs:

| Observed `from` | Allowed `to` |
| --- | --- |
| `active` | `blocked`, `completed`, `abandoned` |
| `blocked` | `active`, `completed`, `abandoned` |
| `finished` | `completed` (legacy migration only) |
| `discarded` | `abandoned` (legacy migration only) |
| `completed`, `abandoned` | None |

If `from` already equals the intended `to`, no transition is needed. If the state is unrecognized or the pair is forbidden, stop and report it. Otherwise call `progress_files_transition({ id, from, to, note, routing: "source" })` with a nonblank single-line `note` of at most 200 characters after trimming, without `|`. Do not supply `path`, `expectedChecksum`, or `now` to the MCP transition. A complete scan, unique valid record and unchanged source are still required by the server. Check acceptance evidence before requesting `completed`.

On `STALE_STATE`, reread and see whether the intended transition still applies. On `state: "partial"`, `recordSaved: true` or uncertain publication/lock release, inspect the reported effects and exact source before any retry. Do not recreate a published record or replay a saved transition. Do not remove a lock without verifying ownership and authority.

For `COLLISION`, look up the existing record before choosing a different name; create never overwrites. For `INCOMPLETE_SCAN` or `AMBIGUOUS_ID`, stop writes and resolve the discovery problem. Never retry a write with the same uncorrected inputs.

## Optional search and diagnostics

`progress_files_search` uses a separate derived cache. Full text uses BM25 and literal AND tokens; semantic/hybrid require configured embedding coverage. `allowLexicalFallback` can degrade missing vectors or coverage to full text and reports the effective mode; provider errors can still fail. Index-mode list, search and context without an ID can return `FILE_INDEX_NOT_READY`; switch to source listing or a known-ID read. Indexed hits can be stale or ambiguous. Use `progress_files_refresh` only when authorized and needed for indexed discovery, and `progress_files_index_status` to inspect readiness. Normal index status may create a cache. Strict-read-only hosts force source listing and omit indexed search, refresh, doctor and mutators.

The [checklist validator](checklist.md#validate-and-summarize) checks notation and recorded gate citations. It does not execute tests or prove a gate passed.

## Legacy Markdown routing

Source-only work does not create, read, update or prune Markdown routing files. Existing files can remain for legacy clients. If the connected host does not advertise `routing: "source"`, report that limitation; do not silently drop the argument and write an index. Authorized body edits and source reads can continue independently. Use legacy mutations only when the existing workflow and permissions explicitly allow those index effects.

Omitting `routing` retains legacy behavior: create maintains the Active row, lifecycle updates the owning index, and `progress_files_start` scaffolds the root and index without a record. `progress_files_doctor` without `fix` can diagnose legacy routing; missing index findings are expected in a source-only store. For authorized legacy repairs, inspect `progress_files_repair_preview`, then pass explicitly approved, distinct 64-hex candidate IDs to `progress_files_repair_apply({ select })`. It re-derives candidates and checks preimages under the lock. Check receipts and reread affected sources; `CANDIDATE_NOT_FOUND` or `PREIMAGE_CHANGED` needs fresh evidence. Avoid `doctor({ fix: true })` as a substitute for selection. If a legacy record saved before an index write failed, preserve the record and reconcile only the authorized index effect.

## Move a record

No progress move tool is advertised. An authorized direct move requires one writer, a safe noncolliding destination, and an explicit scope for path-reference updates and any legacy routing effects. Keep the filename, ID, history and body. Verify the same ID resolves uniquely at the new path. Do not simulate a move with a create.
