# Guarded writes and field operations

Structured objects only. [Tool selection and errors](tool-reference.md). Check live schemas.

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
[guarded writes and retries](backend-workflows.md#guarded-writes-and-retries) and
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
Structures are defined in [the object model](object-model.md#structured-fields).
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
