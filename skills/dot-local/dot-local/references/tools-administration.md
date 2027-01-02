# Definitions, validation, materialization, status and resync

Structured objects only. [Tool selection and errors](tool-reference.md). Check live schemas.

### `objects_definitions`

| Parameter | Type | Notes |
| --- | --- | --- |
| `type` | string, optional | Return only this registered type. |

Returns the registered types with their canonical JSON Schemas, the shared
workflow contract as guidance strings, and, when a type is given, that one
type. An unknown type fails with `UNKNOWN_TYPE`, whose details carry
`registeredTypes`.

This is the authority on the schema of the server you are talking to.

### `objects_validate` and `objects_materialize`

These optional host tools return compact validation/materialization reports.
Validation reads structured sources without writes; materialization publishes
generated artifacts unless `check: true`. Reports default to a summary and
bounded diagnostics, with inventory opt-in and bodies omitted by default.

Their report pagination uses `expectedRevision` from `observation.revision`,
not a list snapshot cursor. Each call freshly validates the entire source
collection, preserving global duplicate and relationship checks. A changed
observation rejects continuation with `SOURCE_CHANGED`. Output size limits do
not reduce that scan work, and a later terminal page is not the whole report.
Materialization continuation requires `check: true` so it cannot republish.
See [validation and materialization](server-operations.md#validate-and-materialize)
for the complete input, page, omission, revision, and output-budget contract.
Separate PG/PM file stores require their matching file doctor.

### `objects_status`

> Show index and synchronization state, embedding configuration/identity, last reports, and bounded known issues with totals, truncation and per-code counts. This call neither checks model files nor runs inference. Provider metadata, zero pending embeddings and dirty: false do not prove future inference success or complete discovery. objects_resync writes derived state and returns the full issue list.

Takes no arguments. Returns the index generation and counts, the registered
type names, the synchronization state, the embedding provider and fingerprint,
the last error, and the issue list.

The issue list is bounded to the first 50 entries, so the response stays
small. It comes with `issuesTotal` (how many issues exist), `issuesTruncated`
(whether the list was cut) and `issuesByCode` (the count per code, over the
whole set). This tool is read-only.

`embeddings.provider` is the configured label; fingerprint and dimensions are
metadata, not successful-inference evidence. Known issues do not establish
exhaustive current health. Resync is not a read-only investigation prerequisite.

### `objects_resync`

Takes no arguments. Refreshes the searchable state and returns the scanned,
indexed, unchanged and deleted counts, every issue it found, and the new
generation.

This is the repair path, and unlike the status snapshot it keeps every issue.
Startup behavior depends on the host. The CLI's resilient server starts a
background projection that does not rename sources; a maintenance framework
can perform filename corrections. Inspect `dot_local_capabilities` for effective
reconciliation effects. An immediate indexed search may find nothing while
existing files await indexing; check `objects_status` for readiness, `syncing`
and the last completed report before interpreting an empty result.
Create indexes its own object immediately even while that pass runs.
It writes derived state and can rename source files, so it is not a read-only
call: do not use it in an investigation that must not change anything.
