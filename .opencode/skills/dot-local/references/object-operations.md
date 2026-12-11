# Canonical source and project-intent operations

## Unified source route

Use this route when advertised for native sources and qualified subsystem
`node:` / `edge:` types. File PM/PG stores retain their own backends. Discover
the available source scope rather than infer identity from labels or a view.

| Need | Operation and boundary |
| --- | --- |
| Discover a type | `structree_types({subsystem?})`; use the returned canonical type and owner. |
| Inspect fields or named slots | `structree_schema({type,storageId?})`; its strict owner schema governs literals, reference slots and required fields. |
| Read a known source | `structree_get({type,id,storageId?})`; retain source path, stable reference and checksum. |
| Discover an unknown ID | Narrow `structree_list` by advertised subsystem/type/text filters; inspect coverage and pages. |
| Change ordinary fields | `structree_patch({type,id,expectedChecksum,patch})`; omitted fields/body survive. Nonempty maps merge, explicit empty maps/lists clear that namespace. |
| Inspect canonical relations | `structree_relations({type,id,direction})`; native slots, subsystem edges and generic links keep their owner and semantic direction. |
| Add a generic cross-subsystem link | `structree_link` with exact `{type,id}` or `{relationId}` endpoints; custom links require `verb`. |
| Delete a source | `structree_delete` with its checksum and all source/workflow/reference guards; remove a view occurrence to hide presentation only. |

Read before writing and inspect source assurance. Do not patch task lifecycle,
claims, acceptance or immutable observations through generic CRUD as a substitute
for their owning workflow. Create uses the complete strict source schema; domain
bodies are empty. Use `storageId` only when the source scope requires it.

Generic links do not change task readiness, queue membership, planning dates,
estimation rollups or view membership. A relation endpoint from
`structree_relations` can be annotated without creating a second definition of
that relationship. A `universal:relation` node is a derived pointer; edit its
backing source, not the pointer. Inverse display wording does not reverse it.
For a literal, use the owner's field rather than invent a node endpoint.

Schema-checked illustrative arguments are in [tool examples](../assets/tool-examples.json).
Their IDs/checksums are fixture values, not live write tokens.

## Native project-intent details

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

Read this for requirements, scenarios, criteria, ADRs, contracts, interfaces,
entities and test definitions. Use compact intent tools for ordinary memory and
progress. The live `objects_definitions({ type })` schema governs fields.

## Find and inspect

Use known IDs with the type's `get`. For unknown identity, use a few content
words with `objects_search`, the relevant `types`, and a small `topN`. Request
the body only when needed. Indexed search can omit recent, unreadable or stale
objects; readable partial records can appear with recovery diagnostics. Fulltext
is token-AND with no stemming or Boolean syntax.
Use explicit `mode: "fulltext"` after embedding errors. See
[tool semantics](../SKILL.md#load-only-the-reference-needed) for exact limits and excerpts.

Use `<type>_list` when enumeration is needed. Native lists start with a fresh
source observation and return `complete`, `total`, `observedCount`, `issues`,
`page`, `observation`, and `continuation`. Discovery completeness is separate from
record validity: partial records may be returned, while unreadable or ambiguous
sources prevent a complete total. `includeBody: false` omits both bodies and
partial raw text from a list response. Do not enumerate a whole type to answer a
known-ID question.

When `continuation.cursor` is supplied, continue the same type with that exact
opaque token. Omit `offset` and `limit` or preserve the cursor's exact next offset
and original page size. Keep any workflow query filters unchanged; a generic list
cursor is not interchangeable with `progress_review`. Omitting `includeBody`
inherits the initial list preference. An explicit value overrides that page only.
Inspect advertised support on older/custom hosts; they may require repeating
`includeBody: false` or only support offset pagination.

Cursor continuation reuses a bounded, expiring in-memory observation without
rescanning source files. Every request without a cursor, including offset-only
pagination, reads sources again. `observation` exposes the original time,
non-transactional consistency, reuse, retention, and any snapshot ID/expiry.
Expired or evicted cursors fail with `SNAPSHOT_UNAVAILABLE`; restart without the
cursor and keep the new observation separate. Wrong scope/offset/page size fails
with `CURSOR_MISMATCH`; tokens are never silently restarted. A snapshot creates
no persistent state and supplies no write authority. See the
[list contract](../SKILL.md#specific-contract-sections) for retention limits and fallbacks.

A qualified absence claim requires all pages of one observation and review of
its source, partial-record and identity diagnostics. `page.hasMore: false` means
no later observed page; it does not establish validity or completeness by itself.
An observation does not guarantee the latest source state. For work-item review,
inspect `matchedCount`, `hasMore`, and `nonExhaustiveReasons`; filters apply after
candidate pagination and a terminal later page remains non-exhaustive. See
[progress continuation](../SKILL.md#specific-contract-sections).

## Author deliberately

Full-object create supplies every required field and relation, even empty arrays
and nullable parents. Full-object update replaces the complete revision. Read
first, retain unknown/unrelated fields, preserve immutable `id` and `createdAt`,
advance `updatedAt` using the real time, and supply the returned checksum. Use a
current type-specific get, not an old retained list record, as the basis for the
change. Inspect partial/identity assurance before writing; recovered fragments
require explicit repair rather than ordinary CRUD. IDs are stable and unique
within their type.

Inspect `concurrency.perOperation` in `dot_local_capabilities({})` where advertised.
The checksum guarantee belongs to the operation:

| Operation | Caller-revision protection |
| --- | --- |
| Ordinary `<type>_update`, `<type>_delete` and `objects_fields_update` | The checksum argument is required, but stale-revision rejection depends on effective `writes.checksumGuard`. Capture/planning profiles enforce it; an unprofiled compatibility host can retain the disabled default. |
| `objects_write` replace/delete | Always enforces the supplied `expectedChecksum`, including in compatibility mode; requires `requestId`, and the current `claimToken` when changing claimed work. |

The guarded protocol returns a durable receipt; retry the same payload with the
same request ID for the same logical operation. A receipt replay is not a fresh
read. Neither list snapshot IDs/cursors nor capability discovery grant mutation
authority. Coordinate participating writers and inspect the connected schema;
single-object protection does not imply a multi-object transaction or fencing of
arbitrary filesystem editors. See
[guarded writes and retries](../SKILL.md#specific-contract-sections).

Use the actual target's type and ID. A target that does not exist can still be
stored; verify meaningful links before writing. Use actual vault-relative paths
for body wikilinks. Preserve frontmatter relations and prose explanations
deliberately, without automatically deriving either from the other.

For supported top-level fields, `objects_fields_get` returns fields and checksum.
`objects_fields_update` preserves the rest of the object but replaces each
supplied field. `evidences`, `reviews` and `fileBindings` are entire arrays:
read and retain previous entries when adding one. Omission retains; `[]` clears;
ADR `decision: null` removes the decision block. Do not treat clearing as rejection.

Use a full update when rationale, relations or prose also change. Structured
fields do not interpret arbitrary `metadata`. Discover support before using
them, and do not invent top-level status fields for non-ADR intent objects.

## Record evidence and decisions

Keep accepted architectural decisions in ADRs. Use `proposed`, `accepted`,
`rejected`, `superseded` or `withdrawn` only with their actual meanings and
provenance. Acceptance does not establish implementation or successful tests.
Use the [object model](../SKILL.md#load-only-the-reference-needed) for required shapes.

Structured evidence sources require real project-relative paths. An unsaved
conversation has no invented file path: attribute the relevant statement and
known context in prose. A historical citation may refer to a historical file;
current `fileBindings` have different existence/confinement requirements.

Record result scope and limits. Do not infer a test pass from a `test-result`
evidence kind, a source binding, a coverage edge or a review timestamp.

## Inspect relationships

Use `objects_trace` for “what is this for?” and “how is it tested?” on supported
project-intent objects. It follows the application's declared purpose and test
roles and returns explanatory paths with source provenance. Inspect source
completeness and traversal boundaries; a linked test is not an executed passing
check. See [semantic traceability](../SKILL.md#load-only-the-reference-needed) for the exact contract and
supported relations.

`objects_relations` reads authoritative sources within its traversal bounds.
Use `neighbors` with `direction` for graph connections; use `impact` to follow
the model's impact semantics. `impact` rejects `direction`. Organizational
relations and `relates` differ from execution dependencies.

Always inspect `complete`, `issues`, `truncated`, `findingsTruncated`, totals and
diagnostic findings when present.
Depth is bounded; an incomplete traversal cannot establish total impact or
absence. Invalid/ambiguous sources can prevent a reliable query entirely.

For a host without `objects_trace`, or to inspect the raw relation separately,
find test definitions claiming one criterion by substituting its actual ID:

```json
{
  "type": "scenario_acceptance_criteria",
  "id": "<actual criterion id>",
  "mode": "neighbors",
  "direction": "incoming",
  "edgeKinds": ["justifies"],
  "depth": 1,
  "types": ["acceptance_test"]
}
```

Read the returned tests and their evidence. Follow incoming `relates` edges
from acceptance tests to scenario tests, then unit tests, when that chain is
relevant. Report separately whether a criterion exists, a test is linked, the
test is implemented, applicable execution evidence exists, and acceptance is
established. Do not collapse those questions into a single coverage percentage.

## Diagnostics

On checksum conflict, reread and reconcile. On source conflict, preserve the
diagnostic and avoid treating recovered fragments as a valid source. Do not
repair by inventing a new ID or overwriting a partial record.

Use `objects_validate` for current structured-source validation when advertised.
Its default response is a compact summary with bounded diagnostics; inventory
and Markdown bodies require explicit requests. Report pages use
`observation.revision`/`expectedRevision` and revalidate the full collection on
each call. They do not reuse list snapshots or narrow global validation. Inspect
source coverage, omitted details and page completeness separately from validity;
a changed revision requires a new observation. See
[validation and materialization](../SKILL.md#specific-contract-sections)
for the full report schema and limits.

`objects_status` describes index/synchronization metadata and bounded known
issues; it is not a truth or inference-health test. `objects_resync` writes
derived state and can rename source files. It is not a prerequisite for an
ordinary read-only query. Check actual authority before repair or materialization.
