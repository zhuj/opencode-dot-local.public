# Progress Operations

Examples are MCP tool calls for the trusted project, not CLI syntax. Confirm the advertised operation and its arguments. Read the current record and confirm writer scope before a mutation. Reads never initialize missing source storage; `progress_files_refresh` reconciles only the configured derived cache (default `.local/.cache/progress-files.sqlite`).

## Start, restart and checkpoints

For an authorized new record, call `progress_files_create` directly. It initializes missing storage. Use `progress_files_start({})` only for separately authorized scaffolding of the root and its `index.md` with no record; it does not overwrite an existing index.

```json
{ "name": "progress_files_create",
  "arguments": { "path": "backend/gateway/checkout",
                 "title": "Backend gateway checkout",
                 "priority": "high",
                 "phase": "Phase 1" } }
```

Create accepts a kebab-case topic path ending in a stub (up to eight total segments), or a root-level `stub` (defaults to a slug from `title`); use one or neither. A trailing `.md` is optional. It returns an active record at `<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md` and an ID of the form `PG-YYYYMMDD-HHmm-<stub>-<uuid>`. Keep the exact returned path and ID. Creation also scaffolds missing topic indexes and adds a row in the owning index. A `COLLISION` never overwrites a record. If a failure reports `recordSaved: true` (for example `INDEX_WRITE_FAILED` or `PUBLISH_UNCONFIRMED`), verify the source and diagnose routing; do not recreate it.

Use a nonblank title, phase and status note without line breaks or `|`. Phase and status note are limited to 120 UTF-16 code units after trimming. The default phase is `Phase 1`; use a different phase only when it reflects the actual plan.

On restart, call `progress_files_read` with exactly one of `id` or a path relative to the progress root. ID lookup requires a fresh, complete scan; `INCOMPLETE_SCAN` or `AMBIGUOUS_ID` blocks an ID-based action. A known path can still be read for diagnosis; it is tried as supplied, then with `.md` only if missing and it has no Markdown suffix. Path lookup does not establish uniqueness or valid lifecycle metadata. Inspect content and check `truncated`, `bytes` and `returnedBytes`. Increase `maxBytes` within configured and tool limits if needed. A supplied `expectedChecksum` guards this read against changed bytes (`STALE_STATE`), not a later write.

Record a checkpoint when a new agent would otherwise lose the decision, finding,
blocker, verification result or next step. Update the checklist and status note on
state changes. A handoff should name the last verified result and next action.
For dependent phases, track owner, dependency and approval gate. Preserve
confirmed findings with paths or links rather than copying source or terminal
output. At completion, check acceptance criteria, fill Report and Lessons
Learned and transition state. Preserve the record and its history.

## Validate checklist notation and gate references

If local reads and script execution are authorized, the optional `scripts/checklist-check.mjs` checks §4/§7 and prints a leaf-task summary. Run from the skill base or use the absolute script path with explicitly scoped record and ledger paths. Use it before a checkpoint claiming progress and before a completion transition when available (see [checklist guide](checklist.md)); it never writes, executes checks or changes lifecycle:

```text
node scripts/checklist-check.mjs <record.md …>
node scripts/checklist-check.mjs --strict --gate GATES.md <record.md>
```

`--gate` checks recorded citations in supplied ledgers; it never executes a `CHECK:` line or proves a gate ran. Exit `0` means no errors (warnings permitted unless `--strict`), `1` findings that fail the selected mode, and `2` usage/read error. Notation findings are separate from source diagnostics.

## Validate, diagnose and search

After an authorized manual edit or move, refresh the derived search cache
only when needed and allowed, then search:

```json
{ "name": "progress_files_refresh", "arguments": {} }
{ "name": "progress_files_search",
  "arguments": { "query": "graph-diff", "mode": "fulltext", "limit": 5 } }
```

For fresh bounded discovery, call `progress_files_list({mode: "source", limit, offset})` without opening a cache or model. Check `sourcePresent`, `scanComplete`, `scanTruncated` and `scanIssueCount`; `total` counts only observed matches, and each offset page is a fresh observation. Use `progress_files_context({id})` only as an excerpt for a known ID. Context without an ID defaults to active and blocked excerpts, uses normal-host indexed listing, and has no explicit source-mode switch. Strict-read-only hosts force source listing and omit indexed search, refresh, doctor and mutators.

Normal list, no-ID context and fulltext search can report `FILE_INDEX_NOT_READY` for a cold cache; a complete scan of an empty source is the exception. Indexed results revalidate returned rows; inspect `staleDropped` and do not infer absence from empty results. `valid: false` or `ambiguous: true` is diagnostic, not a basis for action. Use `progress_files_index_status` to inspect observed counts, scan issues, readiness and coverage; pending coverage is not a queued job count. Normal index status may open/create a cache; strict index status examines source, without cache writes or model initialization.

Fulltext search uses BM25 and literal AND tokens. Semantic and hybrid need a configured provider and eligible embedding coverage. With `allowLexicalFallback: true`, unavailable query vectors or zero eligible coverage can return `effectiveMode: "fulltext"` with `degraded: true` and a reason; provider initialization or inference can still fail.

If advertised, call `progress_files_doctor` without `fix` to diagnose scan health, malformed metadata, duplicates, missing routing and phase issues. `policy: "advisory"` downgrades diagnostic severity but does not make an incomplete or otherwise unhealthy scan complete. It is not a write guard: `fix: true` may apply all derived candidates even with advisory policy. For selected repair use preview/apply below.

## Move a record

Progress paths have optional topic folders, not a required category. No PG
move tool is advertised by this adapter. An authorized direct move needs
coordinated ownership, safe paths and a noncolliding destination. Keep the
filename, PG ID, history and body; never simulate a move with `create`.
Scope the old and new owning index changes and path-reference updates
explicitly. Confirm the same ID resolves uniquely at the new path and
check routing diagnostics when advertised. Refreshing the search cache
cannot repair a source conflict.

## Lifecycle and recovery

```json
{ "name": "progress_files_transition",
  "arguments": { "id": "PG-20261110-1208-discovery-f3207281-dfd3-4721-a933-9bd61cd58a33",
                 "from": "active",
                 "to": "blocked",
                 "note": "Waiting on review" } }
```

Use the recorded current state for `from`; a mismatch fails with `STALE_STATE`. Active and blocked may switch or reach completed/abandoned. Terminal states have no ordinary outgoing move. Legacy `finished → completed` and `discarded → abandoned` are explicit migrations. Supply a nonblank single-line note of at most 200 characters after trimming, with no pipe. MCP transition accepts `id/from/to/note` only; there is no caller-supplied checksum guard. It requires unique identity and valid metadata in a complete scan under the mutation lock, checks record bytes, and writes with internal per-file guards.

The owning index is checked before the record write. On `MISSING_INDEX`, `INVALID_INDEX` or `MISSING_PHASE`, investigate routing or saved phase before any authorized correction; do not guess a phase or date. If the record saves but the index update fails, the response can return `state: "partial"`, `remainingSteps` and `recoveryActions`. Preserve the saved record, reread the exact sources and reconcile the owning row only within authorized scope. `LOCK_RELEASE_FAILED` can supersede an outcome; inspect its saved-effect details and do not remove a lock without authority and verified ownership state. Never replay a transition or assume a failed tool call reverted a write.

Record and index replacements are atomic individually, not as a pair. The lock is `.locks/mutation.lock` under the configured progress root; direct edits do not automatically participate and must not race the tool.

## Reviewable repair

```json
{ "name": "progress_files_repair_preview", "arguments": {} }
{ "name": "progress_files_repair_apply",
  "arguments": { "select": ["<64-hex-id>"] } }
```

Preview never writes. It proposes only known routing edits (template example rows and missing generated Active rows), and can omit unreadable sources. An empty preview does not prove store health. Inspect candidate paths, edits and preimages. Supply a nonempty list of distinct lowercase 64-hex IDs explicitly selected and approved. Apply re-derives candidates from current source under the lock and processes them individually. An old or already-applied ID absent from the new plan is `CANDIDATE_NOT_FOUND`. For a candidate still present, the current bytes must match the preimage to write; matching postimage is `already-applied`, otherwise a mismatch can report `PREIMAGE_CHANGED` and request a fresh preview. An interrupted batch may have written earlier candidates. Inspect results and reread affected paths; re-preview before any further repair. Do not invent missing state or change unrelated content.

## Interviews

```json
{ "name": "progress_files_interview",
  "arguments": { "id": "PG-20261110-1208-discovery-f3207281-dfd3-4721-a933-9bd61cd58a33",
                 "decision": true,
                 "interviewer": "architect",
                 "text": "Keep the sibling cache." } }
```

The tool manages the `<!-- progress-tracking:interview:start/end -->` block inside the record. It requires a complete scan and unique ID; use it to preserve authored content and append a note or confirmed decision. If it reports an uncertain result, reread before repeating. Only repair markers with separate source-write authority and coordinated ownership; diagnose afterward if advertised. Refresh only if indexed discovery needs it and the cache write is authorized.
