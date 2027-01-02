# Per-type create, read, update, delete and list

Structured objects only. [Tool selection and errors](tool-reference.md). Check live schemas.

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
normalization and file naming rules are in [the object model](object-model.md).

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
schema and `retrieval.listPagination` in `dot_local_capabilities({detail:"full"})` when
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
advertised pagination contracts; see [progress tracking](progress-tracking.md)
and [file adapters](file-adapters.md).
