# Tool reference

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Ordinary Memory And Work](#ordinary-memory-and-work)
- [Project queues and tasks](#project-queues-and-tasks)
- [The per-type verbs](#the-per-type-verbs)
- [The global tools](#the-global-tools)
- [Error codes](#error-codes)

This reference records the supplied generic tool contracts and routes to the
compact memory/progress guides. Discover the connected inventory and input
schemas; tool counts, host tools and optional fields vary. Treat the connected
schema as the authority. [Backend workflows](../SKILL.md#load-only-the-reference-needed) documents the
implemented capability/profile, guarded write, typed reference and workflow
extensions; the per-type contracts below remain their compatibility baseline.

The wire name is `project_get`; client namespaces and server prefixes vary.
Use the exact connected inventory instead of constructing a host-specific name.
Registered type names are documented in [the object model](../SKILL.md#load-only-the-reference-needed);
inspect `objects_definitions` when a custom host or schema differs.

## Ordinary Memory And Work

Use the [compact agent workflows](../SKILL.md#load-only-the-reference-needed) before full-object CRUD:
`memory_remember`, `memory_recall`, `memory_revise`, `memory_review`,
`progress_plan`, `progress_update`, `progress_resume`, `progress_review`, and
`session_context`. These tools generate mechanical bookkeeping, preserve omitted
content on revision, and never infer approval or test execution. Advanced memory
navigation remains available through `memory_context`, `memory_search`,
`memory_related`, and `memory_set_status`; their older bounded search/page
semantics differ from the source-scanning `memory_recall` workflow.

`progress_review` has its own candidate-page contract: filters apply after source
pagination, and `matchedCount`, `hasMore`, and `nonExhaustiveReasons` explain the
page's coverage. A terminal later page is still non-exhaustive. See
[progress continuation](../SKILL.md#specific-contract-sections)
before combining pages or interpreting an empty review.

## Project queues and tasks

For a selected structured queue owner, use `tasks_queue_create`,
`tasks_queue_update`, `tasks_create`, `tasks_get`, `tasks_query`, `tasks_tree`,
`tasks_ready`, `tasks_update`, `tasks_transition`, `tasks_checklist` and
`tasks_relation`. Read queues through `task_queue_get` / `task_queue_list`.
These tools keep the task in one canonical `work_item.task` record and reuse
workflow receipts, checksums, claims, acceptance criteria and verification.

Use [task management](../SKILL.md#load-only-the-reference-needed) for the operating workflow
and its [MCP reference](../SKILL.md#load-only-the-reference-needed) for exact
arguments and typed dependency/checklist semantics. The task application applies
additional queue, hierarchy and completion guards to generic writes as well;
generic CRUD is not an alternate way to bypass those invariants.

## The per-type verbs

The generic surface defines five verbs per registered type; the effective host
profile can omit writers. Create and update return
`{ type, object, body, path, checksum }`. Get and list can also return readable
partial records with explicit identity and validation diagnostics.

### `<type>_create`

Creates one object. Supply the complete object, including every base field and
the relation keys, even when they are empty or `null`. The body is optional
and defaults to an empty string.

| Parameter | Type | Notes |
| --- | --- | --- |
| `object` | object | The complete object. Identifiers may use any case; their lowercased forms must satisfy the portable stored-id domain in `object-model.md`. |
| `body` | string, optional | The Markdown content. |

Returns the stored object, its body, its path and its checksum.

Fails with `ALREADY_EXISTS` when the id is taken, and with `VALIDATION` when a
field does not match the schema, including a caller-supplied object id, owner
identifier or identifier inside a relation array whose lowercased form is outside
the portable stored-id domain. Any case is accepted before lowercasing; an invalid
lowercased identifier is refused before any target is considered. Generic
intent-object writes do not validate target existence: a valid id naming a
nonexistent target is stored after lowercase normalization for those types.
Task/queue application guards additionally require resolved ownership and valid
task targets, including on generic writes. All base fields and relation keys are required. The
normalization and file naming rules are in [the object model](../SKILL.md#load-only-the-reference-needed).

### `<type>_get`

| Parameter | Type | Notes |
| --- | --- | --- |
| `id` | string | Object identifier in any case, lowercased before validation and lookup; see the portable stored-id domain in `object-model.md`. |

Reads the current source and returns the object, its body, its path and its
checksum. A readable document with missing, broken or schema-incomplete
frontmatter returns `partial: true`, recovered `object` fields, `identity`,
`issues`, and the original `raw` text; this does not make it a validated revision.
An `assurance` field, when present, reports incomplete discovery and unverified
identity. No required domain values are invented. Fails with `NOT_FOUND` when
absence can be established; ambiguous or unreadable sources have distinct errors.

Use this current-source read before a mutation or a statement about an object's
latest state. A prior list snapshot's checksum describes its retained revision.

### `<type>_update`

Replaces a complete revision. This is not a patch.

| Parameter | Type | Notes |
| --- | --- | --- |
| `id` | string | Object identifier in any case, lowercased before validation and lookup; see the portable stored-id domain in `object-model.md`. |
| `object` | object | The complete object. Identifiers may use any case; their lowercased forms must satisfy the portable stored-id domain in `object-model.md`. |
| `body` | string | The complete new Markdown body. |
| `expectedChecksum` | string | The checksum of the revision being replaced. It must not be empty. |

`id` and `createdAt` are immutable; sending a different value fails with
`IMMUTABLE_ID` or `IMMUTABLE_CREATED_AT`. A stale checksum fails with
`CHECKSUM_CONFLICT` when the effective checksum guard is enabled. Selected capture
and planning profiles enforce it; an unprofiled compatibility host can retain
the original `writes.checksumGuard: false` default. Inspect the per-operation
guarantees in `dot_local_capabilities`; a required checksum parameter alone does
not establish enforcement. The advertised `objects_write` replacement/deletion
protocol always enforces its supplied checksum, including in compatibility mode.

### `<type>_delete`

| Parameter | Type | Notes |
| --- | --- | --- |
| `id` | string | Object identifier in any case, lowercased before validation and lookup; see the portable stored-id domain in `object-model.md`. |
| `expectedChecksum` | string | The latest checksum. It must not be empty. |

Returns `{ type, id, deleted: true }`.

Like ordinary per-type update, stale-checksum protection depends on effective
`writes.checksumGuard`. Read the current validated source first. Partial records
require explicitly scoped repair before ordinary update or delete.

### `<type>_list`

Lists readable records of that type from source files, in identifier order.
Retired records remain listed; inspect `retiredAt` when excluding them. Readable
partial records are included with recovered fields, `partial`, `identity` and
`issues`; enumeration does not turn them into valid objects.

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `limit` | integer | 50 for a fresh request | Between 1 and 1000. Omit on continuation to preserve the original page size; an explicitly different limit fails. |
| `offset` | integer | 0 for a fresh request | Nonnegative. Omit with a cursor to use its position; an explicitly different offset fails. |
| `cursor` | string | omitted | Exact opaque `continuation.cursor` returned by the same type's list on a host advertising snapshot support. |
| `includeBody` | boolean | true for a fresh request; inherits the original preference with a cursor | False omits Markdown bodies and partial raw text. Explicit values override only the requested page. |

The native result contains `objects`, `total`, `complete`, `observedCount`,
`issues`, `continuation`, `page`, and `observation`. Fully decoded entries have
the stored-object shape above; partial entries carry their recovery diagnostics.
`includeBody` controls response projection, so it may change between pages without
changing the retained source observation. Direct get remains available for raw
partial content.

This table is for `<type>_list`, not generic `objects_list` or mounted lists.
See [object read options](object-operations.md#read-and-project-known-objects)
for their distinct defaults and response shapes.

| Result field | Interpretation |
| --- | --- |
| `complete` | Whether this source observation has complete discovery without unresolved identity conflicts or other source omissions; it does not assert that every returned record is schema-valid. |
| `total` | Count of observed readable records, including partials, when discovery is complete; `null` when incomplete. |
| `observedCount` | Number of records observed across the collection, including on an incomplete scan; not just the page length. |
| `issues` | Source diagnostics; inspect these and per-record recovery/identity diagnostics before making absence or validity claims. |
| `continuation` | `{ offset, cursor? }` when another observed page remains, otherwise `null`. |
| `page` | `{ offset, limit, hasMore }`; `hasMore` describes pagination, independently of source completeness. |
| `observation` | `observedAt`, `consistency`, `reused`, `retention`, and, when retained, `snapshotId` and `expiresAt`. |

Older/custom hosts can omit some complete-result metadata. Discover the connected
schema and `retrieval.listPagination` in `dot_local_capabilities({})` when
available; do not assume native cursor behavior on an unadvertised facade.

#### Continue a source observation

Start without a cursor for fresh discovery. When a next cursor is returned,
send that exact token to the same `<type>_list`, omitting `offset` and `limit` or
preserving its exact next offset and original limit. Native cursors are bound to
the type and any application-owned query scope. Do not move them between tools,
types or filtered workflows. For example, a `work_item_list` cursor cannot be
used with `progress_review`; review also binds its `status` and `owner` filters.

The native implementation retains up to two observations per facade for two
minutes, with at most 50,000 records per collection and a combined 64 MiB of
serialized UTF-8 payload accounting. This is not a JavaScript heap limit. The
first source scan still reads the collection; explicit cursor continuation reuses
its retained records without another scan. Every request without a cursor,
including an offset-only request, observes sources again. Offset-only pages may
therefore see intervening source changes.

`consistency: "non-transactional-source-observation"` means the initial filesystem
scan was not atomic. `reused: true` identifies continuation from that observation;
external writes do not update its retained records. Snapshots are process-local,
create no persistent state, and are cleared when the facade closes. They provide
neither current-source revalidation nor authority to write. Before mutation,
get the current validated record and follow that operation's checksum/claim
contract.

`retention: "retained"` supplies snapshot identity and expiry. `not-needed` means
no continuation was required. `item-limit` or `byte-limit` means the observation
was too large to retain; use the returned offset with the fresh-scan limitations
above. A supplied cursor is never silently treated as a fresh request:
`SNAPSHOT_UNAVAILABLE` requires restarting without it after expiry, eviction or
session replacement; `CURSOR_MISMATCH` requires restoring the original scope,
offset and page size or starting fresh; `INVALID_CURSOR` requires a valid returned
token. Do not append a restarted observation to an old result as if it were one
snapshot. A host without advertised cursor support rejects it with
`UNSUPPORTED_CAPABILITY`.

To support a qualified absence claim, enumerate every page of one observation
and inspect its source and identity diagnostics. A terminal page alone does not
represent the entire collection, and a successful observation does not guarantee
the source state after it was read. Other workflow/file tools keep their own
advertised pagination contracts; see [progress tracking](../SKILL.md#load-only-the-reference-needed)
and [file adapters](../SKILL.md#load-only-the-reference-needed).

## The global tools

### `objects_write`

When advertised, this application endpoint supplies durable idempotent source
creation, full replacement, or deletion. Supply `requestId`, `operation`, `type`
and `id`. Create and replace require the complete `object` and explicit `body`;
replace and delete require the current `expectedChecksum`. Unlike compatibility
ordinary per-type updates/deletes, these replacement/deletion checks are always
enforced. Claimed work also requires the current `claimToken`.

The result is `{ receipt, result }`. Retry the same logical request with its same
ID and payload to receive the original receipt; a changed payload with that ID
fails. A replay is not a current-source read. Snapshot cursors do not replace
checksums or claim tokens. Multi-object atomicity and coordination with arbitrary
filesystem editors are not implied. See
[guarded writes and retries](../SKILL.md#specific-contract-sections) and
the per-operation guarantees in `dot_local_capabilities`.

### `objects_fields_get`

Read the current source revision's present supported top-level fields, not
metadata. Input is `{ type, id }`; `type` must be an advertised supported type.
Returns `{ type, id, checksum, fields }`, containing only the supported fields
actually present. No defaults, decision status, freshness, or test success is
inferred. `decision` is returned only for ADR-profile definitions. Use the normal
per-type get for the complete object/body and legacy/custom metadata.

### `objects_fields_update`

| Parameter | Type | Meaning |
| --- | --- | --- |
| `type` | supported type name | Built-in types opt in; custom hosts choose support explicitly. |
| `id` | string | Existing object identifier. |
| `expectedChecksum` | nonempty string | Current revision checksum from a source read. |
| `updatedAt` | RFC3339 string | Caller-authored timestamp with timezone. |
| `fileBindings` | optional array | Replace the entire binding list; `[]` clears. |
| `evidences` | optional array | Replace the entire evidence list; `[]` clears. |
| `reviews` | optional array | Replace the entire review list; `[]` clears. |
| `decision` | optional object or null | ADR-only replacement; `null` removes the block. |

At least one supported top-level field is required. Omitted fields retain their values.
Structures are defined in [the object model](../SKILL.md#specific-contract-sections).
This endpoint replaces supplied arrays. Prefer advertised `objects_history` for
an identified checkpoint/evidence/review append or guarded entry edit. On older
hosts, read first and supply the old array plus the new entry, preserving IDs and
coordinating concurrent writers. A supplied `decision`
also replaces the complete block: preserve its source and other still-applicable
fields intentionally. Example for an ADR with no existing top-level decision,
after reading its current checksum:

```json
{
  "type": "adr",
  "id": "adr-example",
  "expectedChecksum": "<current-checksum>",
  "updatedAt": "2026-10-31T20:00:00Z",
  "decision": { "status": "accepted" }
}
```

Returns the standard `{ type, object, body, path, checksum }` stored revision.
All metadata, identity, creation time, relations and body are preserved.
A stale checksum is refused with `CHECKSUM_CONFLICT` when `writes.checksumGuard`
is enabled; selected capture/planning profiles enforce it, while unprofiled hosts
can retain the legacy disabled default. On conflict, reread and
reconcile the intended delta with the latest arrays rather than blindly
resending a stale replacement. Partial sources fail with `VALIDATION_ERROR`;
do not use these tools as repair or overwrite recovered fields as complete.
Decision edits on non-ADR-profile definitions fail. Structured child fields remain
strict; metadata has no reserved keys and is never interpreted by these tools.

For semantic changes that also alter rationale, links, or relations, read the
complete object and use one per-type update with the top-level fields and body changed.
The focused tool does not update prose or dual-authored links automatically.

### `objects_search`

Search distinct objects in the derived SQLite index using full-text, semantic or
hybrid ranking. Readable partial documents can participate after reconciliation;
their hits expose recovered fields, identity origin and issues. Search is not
exhaustive: `topN` is a maximum, recent objects may be absent, and stale or
unreadable candidates are omitted without refill. Use the type's get tool for a
known id and its source-backed list for enumeration. Startup reconciliation runs
in the background, so search can initially be empty; inspect `objects_status`.
The body is omitted unless `includeBody` is true. `fulltextExcerpt` can disclose
name/title text or raw YAML frontmatter and Markdown body content, including a
complete short document, even when `includeBody` is false; its size limit is not
redaction.

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `query` | string | required | See the exact advertised query description below. |
| `mode` | `fulltext`, `semantic`, `hybrid` | `hybrid` with a provider instance, otherwise `fulltext` | See the exact advertised mode description below. |
| `types` | string[] | every type | See the exact advertised type-filter description below. |
| `topN` | integer | the advertised default, 10 by default | From 1 to the advertised maximum, 100 by default. Read both numbers off the tool schema, because the server states them there. |
| `includeBody` | boolean | false | The body is returned only when this is explicitly true. |

`query`:

> Nonblank search text. Fulltext and hybrid's lexical component require all extracted Unicode letter/number/mark tokens (AND), with SQLite case/diacritic folding and no stemming. Punctuation separates tokens; quotes and * do not enable phrase or prefix search. AND, OR and NOT are literal required words, not operators. Lexical evaluation accepts at most 128 distinct extracted tokens before folding; more fails with an INTERNAL error, while punctuation-only text yields no lexical matches. Lexical search covers name, title and raw Markdown, including YAML frontmatter and body.

`types`:

> Restrict both lexical and semantic candidates to these registered types before ranking limits. Omit for all types; [] searches none. Type and directory names are not added to searchable text. Use the type's list tool to enumerate objects without a content query.

`mode`:

> Defaults to hybrid when the framework has a provider instance, otherwise fulltext. Semantic/hybrid evaluation requires a working provider; the local ONNX provider fetches its pinned model snapshot at startup when the snapshot is missing and downloads are permitted. Use explicit mode: "fulltext" for embedding-free queries or after EMBEDDINGS_DISABLED/EMBEDDINGS_UNAVAILABLE. In hybrid mode a query with no lexical tokens still runs the semantic ranking, and those hits carry no lexical evidence. Valid requests with types: [] return no hits without invoking a provider.

CLI `serve` and `sync` prepare the local ONNX provider; the read-only `status`
command does not. `embeddings.localFilesOnly` defaults to false and permits
fetching missing pinned model files. True keeps offline-only behavior and
reports `MODEL_NOT_CACHED` for a missing snapshot without fetching. Preparation
needs no network request for a complete snapshot and does not load the model;
inference still loads it lazily. A reported preparation failure does not stop
the server or full-text search. Library hosts choose whether to call
`prepareEmbeddings()`; creation does not prepare automatically. No successful
preparation or status metadata guarantees inference readiness. Use explicit
fulltext after provider errors rather than changing configuration yourself.

Returns `{ mode, hits, indexGeneration }`. A hit is `{ type, id, name, title,
path, checksum, score, fulltextRank, fulltextExcerpt?, semanticDistance, matchedChunk }`, where
`fulltextRank` and `semanticDistance` are null when that ranking did not apply,
`matchedChunk` is semantic `{ index, start, end, text }` or null (null for
fulltext-only hits), and `body` is present
only when `includeBody` was true.

Partial hits additionally expose `partial: true`, recovered `object` fields,
`identity`, and `issues`. Their display-label fallbacks are not validated source
facts. Search never returns a dedicated `raw` field; use get for full inspection.

Hybrid hits for a query with no lexical tokens have `fulltextRank: null` and a
set `semanticDistance`, with no lexical evidence.

`fulltextExcerpt` is optional string-or-null on the public surface. The concrete
server always supplies a string for a lexical match, including hybrid with zero
lexical fusion weight, and null otherwise, including semantic-only hybrid hits.
Older/custom producers may omit it, meaning no excerpt was supplied, not that
no lexical match exists. Selection can return name/title or raw YAML Markdown;
there is no promise of a particular column or highest-scoring contribution.
A 32-FTS-token extraction budget precedes the cap of the first
`search.maxMatchCharacters` Unicode code points (1200 by default), including
native `...` markers. Surrogate pairs are not split. This is discovery evidence,
not a complete match explanation: every AND term need not appear, and a small cap
or long token can clip the visible match. The excerpt has no coordinates or
chunk index, no column provenance and no HTML highlighting. Source markup is
text, not sanitized HTML. Semantic `matchedChunk` retains raw-source code-point
coordinates and its existing cap. `includeBody` controls only the `body` property,
not evidence disclosure. Stale/unreadable candidates lose their whole hit and
excerpt without refill; use get for current complete content.

Only a complete successful source enumeration, with its recovery and identity
diagnostics considered, can support a qualified absence claim about that
observation. Revalidation is not a guarantee against subsequent edits.
Identical tokens are deduplicated before SQLite case and diacritic folding;
case variants count separately. The 128-token cap is a self-imposed bound on the
generated FTS5 MATCH expression, not a SQLite limit, and fails rather than
truncates. Two words match anywhere rather than as a phrase; `reconcil*`
searches `reconcil`, and `cafe` can match `café`. Hybrid's provider can fail
before lexical evaluation, even when punctuation produces no lexical tokens.
No semantic/hybrid failure silently falls back to fulltext.

### `objects_trace`

Use this application tool for semantic purpose and test-definition paths from a
supported structured object. It reads fresh source relationships and reports
bounded paths, source provenance, evidence references, and explicit source or
traversal uncertainty. It does not execute tests or establish a passing result.
See [semantic traceability](../SKILL.md#load-only-the-reference-needed) for exact arguments, supported
relationships, limits, and answer interpretation. Discover the connected schema;
older/custom hosts may expose only the generic relation tools below.

### `objects_relations`

> Read the relation graph around one object: what a change reaches, and what justifies a change. Use it for 'what breaks if I changed this decision' and 'which decisions should I review if that scenario is changed'. The graph is read from the Markdown sources, so the answer reflects the vault on disk. The mode 'neighbors' returns relation edges up to the requested depth; 'outgoing' follows each stored edge from source to target, 'incoming' follows it from target to source, and 'both' follows either. An edge is reported with the direction of the walk that first reached it, so the label remains stable at every depth. The mode 'impact' returns the objects a change to the root reaches, following the relation kind: a change to the target of a depends, justifies, contains or owns relation propagates to the holder, and a change to the holder of a uses relation propagates to the target. The impact mode derives its direction from the kind and rejects the direction argument. The edgeKinds filter defaults to depends, uses and justifies in the impact mode, because contains and owns are organizational and relates carries no impact. The findings array reports the link defects the model does not prevent: DANGLING_TARGET, TARGET_TYPE_MISMATCH, AMBIGUOUS_TARGET and CYCLE. A finding is reported only when the defect lies within the queried depth.

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `type` | string | required | The registered type of the object to start from. Ids are unique within a type, not across types, so the type is always required. |
| `id` | string | required | The object identifier to start from. |
| `mode` | `neighbors`, `impact` | `neighbors` | `neighbors` returns the edges adjacent to the object; `impact` returns the objects a change to it reaches. |
| `direction` | `incoming`, `outgoing`, `both` | `both` | Which way the walk follows the stored edges: `outgoing` from the source to the target, `incoming` the reverse. The neighbors mode only; the impact mode rejects it. |
| `edgeKinds` | string[] | `depends`, `uses`, `justifies` in the impact mode; every kind in the neighbors mode | The kinds to follow. |
| `depth` | integer | 1 | From 1 to 10. The number of hops to walk. |
| `types` | string[] | every type | Restricts which related types are reported. The traversal still passes through the excluded types. |
| `includeRetired` | boolean | true | A retired object still links, so excluding it hides real impact. |

The response carries the root, the discovered `edges` with their kind, field,
direction, distance and affected endpoint, the `affected` set with the path
that reached each object, the `findings`, `totalEdges`, `truncated`,
`findingsTotal` and `findingsTruncated`.

The `direction` of an edge is the direction of the walk that first reached it,
which is the one nearest the root, so one edge keeps one label at every depth.
A target that names no object is not in the `affected` set, because it is not
an object; its edge and its finding still report the broken link. Readable partial
sources contribute only safely recovered, descriptor-shaped relation fields;
their warnings appear in `issues` with `complete: false`. Unreadable or duplicated
sources still refuse a reliable query with `SCAN`, `DUPLICATE_ID` or
`SOURCE_CONFLICT`. Inspect completeness as well as traversal limits.

The relation kinds and the way a change propagates along each of them:

| Kind | Fields | A change to the target reaches the holder | A change to the holder reaches the target |
| --- | --- | --- | --- |
| `depends` | `dependsOn` | yes | no |
| `justifies` | `commitsTo`, `commitment.scenarios`, `commitment.features`, `commitment.goals` | yes | no |
| `uses` | `usedBy`, `usedIn` | no | yes |
| `contains` | `partOf` | yes | no |
| `owns` | `project`, `scenario` | yes | no |
| `relates` | `relatesTo` | no | no |

A `uses` relation is stored on the provider, so it is the only kind whose
impact runs along the stored edge rather than against it.

`findings` reports the link defects the model does not prevent, because the
framework stores relation targets as written and never checks them:

| Code | Meaning |
| --- | --- |
| `DANGLING_TARGET` | The target id names no object of any type. |
| `TARGET_TYPE_MISMATCH` | The target exists, but in a different type than the field declares. The link is still followed. |
| `AMBIGUOUS_TARGET` | The target id is held by more than one type and the declared type does not hold it. |
| `CYCLE` | A genuine back-edge. It is reported and not expanded. |

A finding is reported only when the defect lies within the queried depth. The
findings list is bounded to the first 100 entries and carries `findingsTotal`
and `findingsTruncated`. A cycle is reported when its closing edge lies within
the hop budget, so a self-reference is reported at a depth of one.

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
See [validation and materialization](../SKILL.md#specific-contract-sections)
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

## Error codes

A generic object call that fails inside the tool comes back as
`{ error: { code, message, details } }` with `isError` set. Optional host tools
can use their own report/diagnostic envelopes. Generic schema rejection can name
the invalid argument before the callback runs. Validation/materialization report
tools instead return a fixed bounded schema diagnostic without echoing invalid
argument names or values.

| Code | Meaning | What to do |
| --- | --- | --- |
| `VALIDATION` / `VALIDATION_ERROR` | The input does not match the schema, including a caller-supplied identifier whose lowercased form is outside the portable stored-id domain | Supply an identifier valid after lowercasing; check `objects_definitions` for other field errors |
| `ALREADY_EXISTS` | The id is taken | `get` it and update it, or choose another id |
| `NOT_FOUND` | No object with that id in the addressed type | Verify the type/identity; use narrow discovery or source enumeration as needed, without creating a duplicate from one miss |
| `DUPLICATE_ID` | Several objects of that type share one id, so a read of that id cannot resolve which object it means | Inspect the conflicting source paths. Ordinary CRUD cannot choose the intended identity; use an explicitly scoped source-repair plan when authorized |
| `CHECKSUM_CONFLICT` | The revision moved since you read it | `get` it again and reapply the change |
| `INVALID_CURSOR` | The list continuation token is malformed or invalid | Use the exact returned token, or start a fresh request without one |
| `CURSOR_MISMATCH` | The cursor belongs to another type/query, or the supplied offset/limit differs | Restore the original scope, exact continuation offset and original page size, or start fresh |
| `SNAPSHOT_UNAVAILABLE` | The retained observation expired, was evicted, or belongs to another server session | Restart without the cursor; keep the new observation separate from earlier pages |
| `SOURCE_CHANGED` | Fresh validation/materialization observations differ from the requested report revision | Restart report inspection at zero offsets without the old `expectedRevision`; use `check: true` for materialization |
| `UNSUPPORTED_CAPABILITY` | The host does not advertise or provide the requested capability, including snapshot continuation | Inspect its inventory/capabilities and use its supported contract; offset-only list requests remain fresh reads |
| `IMMUTABLE_ID` / `IMMUTABLE_CREATED_AT` | An update tried to change a frozen field | Keep the original values |
| `UNKNOWN_TYPE` | The type name is wrong | The details carry `registeredTypes` |
| `EMBEDDINGS_DISABLED` | Semantic or hybrid search without a provider | Use `mode: "fulltext"` |
| `EMBEDDINGS_UNAVAILABLE` | The embedding provider failed | Use `mode: "fulltext"` |
| `INTERNAL` | An internal failure, including lexical encoder overflow above 128 distinct extracted tokens | Shorten an over-limit query; report other internal failures |
| `SOURCE_CONFLICT` | The server cannot establish a consistent state for that type: the scan did not complete, or it found invalid or duplicate objects | The details carry the scan issues and `objects_status` carries the counts. Report it for operator resolution; creating under a different id does not clear it |
| `SCAN` | The read needed to establish object identity could not be completed | The message says why, but names no object. Report it for operator investigation; another `get` may fail for the same reason |
| `CONFIG` | The server was started with an invalid configuration | Inspect the diagnostic and effective configuration; make a scoped correction only when configuration work is authorized |
| `REGISTRY` / `INVALID_DEFINITION` | A registered type is not usable | A server-side fault, not a caller mistake. Report it |
| `CLOSED` | The server is shutting down | Do not retry in this session |
