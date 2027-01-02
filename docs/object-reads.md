# Choosing an object read

- For registered native objects, find fields with `objects_definitions` and read values with `objects_get` (`object.title` in the legacy response).
- For qualified `node:` or `edge:` types, use `structree_types` and `structree_schema` on hosts that mount them. Read values with `structree_get` (`source.object`, for example `source.object.label`) or `objects_get` (`object`). `x-structree` in the owner schema describes named slots, not another copy of the values. Use `storageId` when required to select a mounted source. The `archimate_*` reads use the same storage but keep the ArchiMate owner restriction.
- Use the existing typed operations for domain changes. The reads below do not change owners, guards, or mutation contracts.

## Normalized responses and field slices

`objects_get`, `objects_list`, `structree_get`, `structree_list`, `archimate_get`, and `archimate_list` retain their existing response shapes unless you send `format: "normalized"`. A normalized get returns `{ data, meta, warnings, next }`. `data` holds the object fields. `meta` includes `type`, `id`, `checksum`, source `path`, and `partial`. It also carries `storageId`, `reference`, `entityId`, and native identity information when the reader supplies them; absent provenance is not invented. A normalized list puts an array of the same envelopes in `data` and the list's pagination and observation metadata in its outer `meta`. `warnings` and `next` are always arrays on normalized results.

With `fields: ["title", "relations.commitment.features"]`, return only those object fields, preserving their nested shape. Provide 1–24 paths, each at most 120 characters and six dot-separated segments. Segments start with an ASCII letter or underscore and may also contain digits and hyphens. The prototype-related names `__proto__`, `constructor`, and `prototype` are rejected. Paths select own object properties, not array indices, wildcards, envelope metadata, or the source body. Selecting a parent returns its whole value. Selected `null` stays `null`; missing paths are omitted, and no matches yields `{}`. An empty list is `[]`; a missing object is an error, not an empty object.

Both formats mark a field slice with `projection.fields` on the source or collection metadata (`meta.projection.fields` when normalized). A slice is **not safe for full replacement**, even when it carries a checksum. `partial: true` instead means the source itself was not fully decoded. `PARTIAL_SOURCE` can accompany recoverable data; `UNVERIFIED_IDENTITY` means the native reader could not verify identity across the source inventory, even if `partial` is false. Normalized warnings use codes, not free-text source diagnostics. An incomplete direct native list retains `complete: false`, `total: null`, and `observedCount` rather than implying an empty or complete inventory.

Bodies are off by default for normalized responses, batch reads, and fresh field-only projections. Set `includeBody: true` to opt in. It adds `meta.body` to normalized object envelopes, including an empty string for an empty body. Normalized results never return `raw`; a legacy read with body enabled can include `raw` for a partial native source. Calls without `format` or `fields` keep their previous defaults.

For native `objects_list` cursors, continue with the same type and limit; use the cursor and its offset from `meta.continuation` (or the sole `next` entry) when advertised. Legacy-format cursor requests without `includeBody` inherit the original page's body preference, even with `fields` set. Normalized pages require explicit `includeBody: true` on each request. Qualified and Structree lists use offset/limit; the next offset is in `next` when another page is available. An empty `next` means no follow-up page was reported.

If a cursor returns `SNAPSHOT_UNAVAILABLE` with `restartRequired: true`, restart without the cursor. Do not retry the unavailable snapshot.

## Mounted native sources

Mounted native reads with `format` or `fields`, Structree reads with explicit `includeBody`, and mounted items in any batch use the ordinary native read path. They observe the selected mounted sources at read time rather than trusting the last cache publication. Archived and tombstoned native objects are not returned. A native get for a hidden object returns `NOT_FOUND` just like a missing object. Legacy scoped reads and explicit recovery operations retain their behavior.

If the source observation fails or is incomplete, these reads return `NATIVE_PROJECTION_INCOMPLETE` instead of returning retained rows or counts. Reconcile the mounted source inventory before retrying. Mounted lists that use a fresh observation do not return a cache observation token. Mixed lists check the native types in scope; authored-only lists and qualified object reads do not depend on native completeness.

If multiple files claim the same native type and ID, an ordinary mounted list returns `DUPLICATE_ID` before visibility, text filters, or pagination can hide the conflict. Resolve the duplicate source files before retrying. For an unknown storage, select a mounted `storageId`.

For `UNKNOWN_TYPE` on an unscoped native read, use `objects_definitions` if the host exposes it; otherwise consult a host or catalog that provides that lookup. For `UNKNOWN_SOURCE_TYPE` on a mounted read, use `structree_types` if exposed; otherwise consult a supporting host or catalog (for example, `development` or `full`) with the relevant sources. These suggestions do not imply permission to change the current host or catalog.

## Batch get

```json
{
  "items": [{ "type": "project", "id": "roadmap" }, { "type": "adr", "id": "storage" }],
  "fields": ["title"],
  "format": "normalized"
}
```

`objects_get_many` accepts 1–25 `{type, id, storageId?}` addresses. Read results retain the request order and duplicates, with the same source selection as `objects_get`. This is not a transactional snapshot. Legacy success is `{ objects, count }`; normalized success keeps the array of object envelopes in `data` and the count in `meta.count`. The first failed read fails the whole batch with a source error code and, for controlled item errors, a zero-based `error.details.index`. A result that exceeds the 1 MiB serialized MCP result budget fails with `RESPONSE_BUDGET_TOO_SMALL`; request fewer items, select fewer fields, or omit the body. The tool never silently drops rows.
