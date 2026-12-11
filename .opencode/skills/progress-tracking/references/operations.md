# Progress Operations

Tool calls below are JSON arguments for the dot-local MCP server serving this
project — not CLI syntax. Inspect the current record and its owning index before
a mutation. Read-only tools never initialize a missing tree; `progress_files_refresh`
creates only the derived search cache (`.local/.cache/progress-files.sqlite`),
never source records.

## Start, restart and checkpoints

With permission to initialize, call `progress_files_start`, then create a record:

```json
{ "name": "progress_files_create",
  "arguments": { "path": "backend/gateway/checkout",
                 "title": "Backend gateway checkout",
                 "priority": "high",
                 "phase": "Phase 1" } }
```

`create` creates the root if missing, creates missing topic indexes on the path,
adds an Active row in the closest index, and writes the record as
`<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md`. A filename collision fails rather than
overwriting. On restart, use `progress_files_context`
(optionally `{ "id": "..." }`) and `progress_files_list`; read the root and
relevant child indexes, then the files-first discovered entries. Invalid
metadata and duplicate IDs remain visible with diagnostics. A folder missing
`index.md` is still scanned; fix its routing, don't call the file absent —
`progress_files_doctor` reports it.

Record a checkpoint when a new agent would otherwise lose the decision, finding,
blocker, verification result or next step. Update checklist and index note on
state changes. A handoff should name the last verified result and next action.
For dependent phases, track owner, dependency and approval gate. Preserve
confirmed findings with paths or links rather than copying source or terminal
output. At completion, check acceptance criteria, fill Report and Lessons
Learned, transition state, and keep only the ten most recent Completed rows in
the index when pruning is needed; never delete a progress record to prune it.

## Validate, diagnose and search

After manual filesystem edits (rename, move, index fixes), refresh the derived
cache, then search:

```json
{ "name": "progress_files_refresh", "arguments": {} }
{ "name": "progress_files_search",
  "arguments": { "query": "graph-diff", "mode": "fulltext", "limit": 5 } }
```

`fulltext` (BM25, literal tokens, AND) works everywhere. `semantic`/`hybrid`
require a configured embeddings provider; on deployments with embeddings
disabled they either error `CAPABILITY_UNAVAILABLE` or degrade to
`effectiveMode: "fulltext"` with `degraded: true` when callers allow it.
Stale cache hits are revalidated and dropped. A hit with `ambiguous: true`
means the same PG ID appears more than once; `valid: false` means the record's
frontmatter could not be parsed — both are diagnostic, not guidance.

Use `progress_files_doctor` for scan health, malformed records, duplicates,
missing phases and routing rows. `policy: "advisory"` downgrades repairable
findings to warnings (read-only). `fix: true` applies only currently
re-derived, checksum-verified repair candidates; it never invents states.

## Move a record or fix routing

Progress paths are `<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md`; project memory
instead requires exactly one category segment. A move is not repaired by
renaming plus re-scanning. With authorization to move, retain the record
filename, ID and body. Check the destination and every ancestor from the root;
each must have an `index.md` with a child topic route, and the closest index
must route the moved record. Remove the old owning row only after confirming
the new route. A newly introduced topic is not already linked by its
grandparent. Don't use `create` to make a duplicate record or assume it
repairs an existing move. Without authorization for routing edits, report the
missing route.

After a move or manual edit, call `progress_files_refresh` so the derived
cache and FTS see the new layout, then `progress_files_doctor`. For a reviewable
generated route, run `progress_files_repair_preview` and inspect the candidate
diff and ID. If the candidate covers the missing child and owning record routes,
apply only its explicitly selected ID. If a folder has no index and no safe
candidate, create or update that index only with explicit approval, using the
index template in [Safety and deeper procedures](../SKILL.md#safety-and-deeper-procedures).
Verify every ancestor route. Check old
links and unrelated authored text before claiming the move is complete. Use
`progress_files_doctor` for managed Markdown/record diagnostics; don't mistake
link repair for index routing repair.

## Lifecycle and recovery

```json
{ "name": "progress_files_transition",
  "arguments": { "id": "PG-2026-11-10-1208-discovery",
                 "from": "active",
                 "to": "blocked",
                 "note": "Waiting on review" } }
```

Use the recorded current state for `from`; a stale `from` fails with
`STALE_STATE`. Active and blocked may switch or reach completed/abandoned.
Terminal states have no ordinary outgoing move. Legacy finished and discarded
need explicit migrations to completed and abandoned. Supply a safe single-line
note. `MISSING_PHASE` requires explicit phase reconciliation; don't invent a
phase or terminal date. If `PARTIAL_TRANSITION` occurs, keep the saved file and
use reported remaining steps plus the saved path to reconcile the index. Never
blindly retry a transition with a stale `from`.

Mutation tools are serialized by `.local/.progress/.locks/mutation.lock`;
direct filesystem edits to the same record must not race a transition.
Record → index recovery stays minimal and honest: `PARTIAL_TRANSITION` reports
what was written and what remains.

## Reviewable repair

```json
{ "name": "progress_files_repair_preview", "arguments": {} }
{ "name": "progress_files_repair_apply",
  "arguments": { "select": ["<64-hex-id>"] } }
```

Preview never writes. Keep the returned candidate ids; `repair_apply`
re-derives candidates from the current source under the mutation lock and
refuses anything it cannot verify end-to-end (`PREIMAGE_CHANGED`). An already
applied candidate is gone and reported `CANDIDATE_NOT_FOUND`. Apply only the
explicitly selected ids you inspected; no apply-all. The supported cleanup is
limited to exact historical placeholder rows in the recognized sections and
generated Active routing rows for valid active records of the same directory —
nothing else is inferred.

## Interviews

```json
{ "name": "progress_files_interview",
  "arguments": { "id": "PG-2026-11-10-1208-discovery",
                 "decision": true,
                 "interviewer": "architect",
                 "text": "Keep the sibling cache." } }
```

The tool manages the `<!-- progress-tracking:interview:start/end -->` block
inside the record, preserving existing notes and appending new ones. Never
hand-edit the markers unless the tool fails; if it does, edit the block and
run `progress_files_refresh` + `progress_files_doctor` afterwards.
