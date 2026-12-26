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

Use `objects_get` or the type's `get` for known native IDs. For unknown identity,
use a few words with `objects_search`, relevant `types` and a small `topN`.
Request the body only when needed. Indexed search can omit recent, unreadable
or stale objects; readable partial records can appear with recovery diagnostics.
Fulltext is token-AND with no stemming or Boolean syntax.
Use explicit `mode: "fulltext"` after embedding errors. See
[tool semantics](../SKILL.md#load-only-the-reference-needed) for exact limits and excerpts.

### Read and project known objects

Use `objects_get({type,id,storageId?})` or `objects_get_many` when advertised.
Discover native attributes with `objects_definitions` and qualified attributes
with the mounted `structree_schema`. Values are under `object` on legacy
`objects_get`, or `source.object` on legacy `structree_get` / `archimate_get`;
`x-structree` declares slots, not values. Use the mounted `storageId` when needed.

`objects_get_many` accepts 1–25 `items` with `{type,id,storageId?}` and the same
source selection as `objects_get`. It preserves order and repeated addresses,
not a transactional snapshot. Legacy success is `{objects,count}`; normalized
success puts the entries in `data` and the count in `meta.count`. A failed item
fails the batch, with its zero-based `error.details.index` for controlled item
errors. A result over 1 MiB including MCP compatibility text fails with
`RESPONSE_BUDGET_TOO_SMALL`; reduce items or fields, or omit bodies. No rows are
silently dropped. See [tool examples](../assets/tool-examples.json).

Generic get/list/batch, Structree get/list and ArchiMate get/list support
`format:"normalized"` for `{data,meta,warnings,next}`. The get puts fields in
`data` and identity, checksum, path, partial state and available provenance in
`meta`. A list puts object envelopes in `data` and pagination/observation in
outer `meta`; `warnings` and `next` are arrays. Warnings such as `PARTIAL_SOURCE`
and `UNVERIFIED_IDENTITY` concern the source, not whether fields were selected.

Use `fields` in either format for 1–24 own object-field paths, each up to 120
characters and six dot-separated segments. Segments start with an ASCII letter
or underscore and can also contain digits and hyphens. Prototype-related names,
array indices and wildcards are invalid. Selecting a parent retains its whole
value; missing paths are omitted, and selected nulls stay null. The slice marker
is `projection.fields` on the legacy source/collection or `meta.projection.fields`
when normalized. A slice is **not** safe for full replacement even with a checksum.

| Read | Body when `includeBody` is omitted |
| --- | --- |
| Normalized reads, batch reads, fresh field slices | Omitted |
| Legacy `objects_get`, `structree_get/list`, `archimate_get/list` without fields | Included |
| Fresh legacy `objects_list`, direct or mounted | Omitted |
| Fresh native `<type>_list` | Included |
| Native cursor page in legacy format | Inherits the initial preference, even on a generic page with `fields` |

`includeBody:true` adds `meta.body` on normalized object entries (even an empty
body) or the legacy body. Normalized output never includes `raw`; body-enabled
legacy reads can return partial native raw content where provided.

### Continue a list

Native `objects_list` and `<type>_list` can return `complete`, `total`,
`observedCount`, `page`, `observation` and `continuation`. Incomplete direct
native lists keep `complete:false` and `total:null`, not an empty inventory.
Legacy results can include source diagnostics; normalized lists use warnings.
`objects_list` accepts a limit of 1–200; see the per-type contract for its own bounds.

Follow `continuation` (`meta.continuation` or its `next` entry when normalized).
On a cursor page keep the same type and limit; use the cursor and its next
offset, or omit offset and limit to accept the retained values. Keep workflow
filters unchanged and use each cursor only with its own tool and scope.
A body override applies to that page only; normalized pages need explicit
`includeBody:true` on every page where a body is needed. On older/custom hosts
inspect whether cursors are supported. Mounted/qualified and Structree/ArchiMate
lists use offset/limit, not cursors; normalized `next` gives the next offset
when available. An empty `next` means no follow-up was reported.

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

### Check mounted native source visibility

Mounted native generic reads with `format` or `fields`, Structree reads with
any explicit read option (including `includeBody`), and mounted batch items
observe current native sources. These ordinary reads exclude archived and
tombstoned objects. A hidden get returns `NOT_FOUND` like a missing one. A get
with a visible match and duplicate file claims fails with `DUPLICATE_ID`.
An ordinary mounted list rejects duplicate type/ID claims before visibility,
text filtering or pagination can hide them. Do not choose one copy.

Failed or incomplete observations can produce `NATIVE_PROJECTION_INCOMPLETE`,
not a retained page or count. Reconcile the actual inventory through its owner
before retrying. A fresh mounted page has no cache observation token. Mixed
lists check native completeness for the types in scope; authored-only lists
and qualified object reads do not require native completeness. Legacy scoped
reads without these switches and explicit recovery retain their own behavior.

For `UNKNOWN_TYPE` use `objects_definitions` on a supporting host/catalog; for
`UNKNOWN_SOURCE_TYPE` use `structree_types` with the relevant mounts. For
`UNKNOWN_STORAGE` select a mounted `storageId`. These are discovery paths,
not authorization to alter a host or repair a source.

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
