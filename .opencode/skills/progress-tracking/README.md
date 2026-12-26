# Progress Tracking Skill

[SKILL.md](SKILL.md) routes the workflow. Use the advertised `progress_files_*` tools on the dot-local MCP server serving the trusted project with `progressFiles` enabled. Confirm the effective profile and configured root (default `.local/.progress/`). No standalone lifecycle helper is required. An absent operation is not permission to use a broader profile or bypass an intentional restriction with filesystem writes.

The optional read-only `scripts/checklist-check.mjs` checks notation and classifies recorded gate citations without running them; see [the checklist guide](references/checklist.md). Its isolated fixture tests are in `tests/checklist-check.test.mjs`. The [Superself reference](superself-superself/REFERENCE.md) describes a separate external backend, not a dot-local tool.

Read [SKILL.md](SKILL.md) for the short task router and
[operations](references/operations.md) for moves, checkpoints and
partial recovery. Progress paths have optional nested topics and no category
segment. Project memory requires exactly one category segment; the path
grammars aren't identical. Existing `.local`, progress-root, topic and record
symlinks may resolve inside the project or current user's home. The tools preserve
logical paths and file aliases; they do not create links or relocate storage.
See the storage layout contract.
Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

Examples (tool calls, not CLI syntax):

```json
{ "name": "progress_files_list", "arguments": { "mode": "source", "limit": 10, "offset": 0 } }
{ "name": "progress_files_read", "arguments": { "path": "backend/gateway/2026-11-10-1208-checkout.md" } }
{ "name": "progress_files_search", "arguments": { "query": "materialization", "mode": "fulltext", "limit": 5 } }
{ "name": "progress_files_index_status", "arguments": {} }
{ "name": "progress_files_refresh", "arguments": { "embeddings": false } }
{ "name": "progress_files_create", "arguments": { "path": "backend/gateway/checkout", "title": "Checkout gateway", "priority": "high" } }
{ "name": "progress_files_doctor", "arguments": { "policy": "advisory" } }
```

Use the returned ID (new IDs have shape `PG-YYYYMMDD-HHmm-<stub>-<uuid>`) or the record path relative to the progress root, never both in a read. Retain existing legacy IDs. A path read does not establish ID uniqueness. Check truncation and read diagnostics before resuming or acting.

`progress_files_create` initializes missing storage and creates a record. `progress_files_start({})` is only for scaffolding the root and its `index.md` without creating a record. Creation and transitions maintain the owning routing index separately from the record, using the mutation lock under the configured root.

Read, ID-specific context and source-mode list need no derived cache. Normal indexed readers and index status may open/create a cache; authorized refresh reconciles it only, never the source. Strict-read-only hosts force source listing and omit search, refresh, doctor and mutators; source reads, index status and repair preview remain available if the effective profile exposes them. See [operations](references/operations.md) for scan and search diagnostics.

For reviewable, selected repair:

```json
{ "name": "progress_files_repair_preview", "arguments": {} }
{ "name": "progress_files_repair_apply", "arguments": { "select": ["<id-from-preview>"] } }
```

Preview is read-only. Apply only nonempty, distinct IDs from a reviewed preview. Apply re-derives candidates under the mutation lock; an absent ID reports `CANDIDATE_NOT_FOUND`, and a differing preimage during apply can report `PREIMAGE_CHANGED`. Inspect each result and re-read affected sources; an error need not undo earlier writes. Do not substitute `doctor({fix: true})` for selected repair.
