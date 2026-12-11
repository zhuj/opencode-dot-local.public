# Progress Tracking Skill

`SKILL.md` defines the workflow. The progress tools are served by the
project's dot-local MCP server (registered in `.opencode/opencode.json`),
which reads and writes the `.local/.progress/` tree directly; no standalone
Node helper is required or supported.

Prereq: the server must serve this project with `progressFiles` enabled
(`object-mcp.config.json` and `examples/fulltext.config.json` ship with it
enabled). When the tools are absent, use ordinary filesystem reads and writes —
`.local/.progress/` remains authoritative.

Read [SKILL.md](SKILL.md) for the short task router and
[operations](references/operations.md) for moves, routing, checkpoints and
partial recovery. Progress paths have optional nested topics and no category
segment. Project memory requires exactly one category segment; the path
grammars aren't identical. Existing `.local`, progress-root, topic and record
symlinks may resolve inside the project or current user's home. The tools preserve
logical paths and file aliases; they do not create links or relocate storage.
See the storage layout contract.
Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

Examples (tool calls, not CLI syntax):

```json
{ "name": "progress_files_context", "arguments": {} }
{ "name": "progress_files_context", "arguments": { "id": "PG-2026-11-10-1208-discovery" } }
{ "name": "progress_files_list", "arguments": { "statuses": ["active"], "limit": 10 } }
{ "name": "progress_files_read", "arguments": { "id": "PG-2026-11-10-1208-discovery" } }
{ "name": "progress_files_search", "arguments": { "query": "materialization", "mode": "fulltext", "limit": 5 } }
{ "name": "progress_files_index_status", "arguments": {} }
{ "name": "progress_files_refresh", "arguments": { "embeddings": false } }
{ "name": "progress_files_start", "arguments": {} }
{ "name": "progress_files_create", "arguments": { "path": "backend/gateway/checkout", "title": "Checkout gateway", "priority": "high" } }
{ "name": "progress_files_transition", "arguments": { "id": "PG-2026-11-10-1208-discovery", "from": "active", "to": "blocked", "note": "Waiting on review" } }
{ "name": "progress_files_doctor", "arguments": { "policy": "advisory" } }
{ "name": "progress_files_repair_preview", "arguments": {} }
{ "name": "progress_files_repair_apply", "arguments": { "select": ["<64-hex-id>"] } }
```

`progress_files_read` requires exactly one of `id` or `path`. IDs are
`PG-YYYYMMDD-HHmm-<stub>-<uuid>`; duplicates fail as `AMBIGUOUS_ID`.
`index_status` reports discovered/embedded/pending counts, issues and cache
generation; `progress_files_refresh` reconciles the derived search cache
(`.local/.cache/progress-files.sqlite`) — it never touches the source records.
Mutating tools are serialized by `.local/.progress/.locks/mutation.lock`;
never stack direct filesystem writes against an in-flight transition.

Resume-style readers do not initialize source records. Normal indexed reads
can create or update the derived cache; strict-read-only hosts provide source
reads without cache writes and omit indexed search. `progress_files_start` and
`progress_files_create` initialize source storage.

`progress_files_search` modes: `fulltext` (BM25, default, works everywhere),
`semantic` and `hybrid` (require a configured embeddings provider — the fulltext
config runs with embeddings disabled, semantic search reports
`CAPABILITY_UNAVAILABLE` or degrades to `effectiveMode: "fulltext"` with
`degraded: true` when `allowLexicalFallback: true` is supplied).

For reviewable, selected repair:

```json
{ "name": "progress_files_repair_preview", "arguments": {} }
{ "name": "progress_files_repair_apply", "arguments": { "select": ["<id-from-preview>"] } }
```

Preview never writes. Apply re-derives candidates from the current source
under the mutation lock and requires the explicit selected ids; a changed
preimage reports `PREIMAGE_CHANGED`, an already-applied candidate is gone and
reported `CANDIDATE_NOT_FOUND`. No apply-all.

`scripts/progress-tracking.mjs` has been removed; the dot-local tools are the
supported agent interface; coordinated direct source edits remain available.
