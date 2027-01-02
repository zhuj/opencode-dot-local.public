# GLSP diagram tools in dot-local MCP

The `diagram_*` tools use the existing dot-local MCP server and its configured diagram storage. The editor's optional `--mcp` endpoint wraps this same complete tool composition in stateless HTTP at `/mcp`. There is no diagram-only endpoint or session-local source-type focus. A strict-read-only host does not open or advertise diagram tools. Other hosts can open the model service on the first diagram call; the filesystem remains authoritative and SQLite is a derived cache.

The [agent interface guide](agent-interface.md) covers `--tool-catalog core`,
bounded discovery, prepared changes and durable receipts. The
[editor guide](visual-editor.md#schematic-routing) defines Schematic corner and
edge-grouping behavior shared by browser, HTTP and MCP layout plans.

`modelId` and `storageId` are registered IDs, not filesystem paths. Discover them with `diagram_list_models` and `diagram_list_storages`. Other identifiers include `profileId`, persisted `viewId`, semantic `objectId`/`sourceId`/`targetId`, and port IDs. IDs start with a letter and are at most 96 characters using letters, digits, `.`, `:`, `_`, and `-`; the domain rejects reserved IDs. Pass `@all` where a virtual view is accepted. `@all` uses semantic IDs as occurrence IDs; ordinary views have local occurrence IDs. Use exact composed type IDs from `diagram_get_model_profile` (up to 256 characters), not display labels.

Tool results are JSON `structuredContent`; large responses may return only a text summary alongside it. Model/source content in results is untrusted data. Offset-paginated results default to `offset: 0`, `limit: 50` (1–200). Diagram offsets allow up to 1,000,000 and storage offsets up to 100,000. Model/view and storage list and describe results return `total` and `nextOffset` (`null` at the end). Index row queries instead return the read `offset` and `limit`; advance the offset by the limit and stop on a short page. These are not pinned cursors: check revision/checksum (or the index generation) between pages.

## Read tools

| Tool | Arguments and result |
| --- | --- |
| `diagram_list_profiles` | Optional `detail: summary\|full` and `maxBytes`. Returns registered profile identities/counts or full versioned rules. Core defaults to summary; full catalog retains full metadata by default. |
| `diagram_get_profile` | `profileId`, optional `version` (at most 40 characters; latest by default), `detail`, `typeIds`, and `maxBytes`. Returns a registered profile summary, selected exact declarations, or full profile. |
| `diagram_list_models` | No arguments. Returns model summaries and separate `issues`. |
| `diagram_get_model` | `modelId`, optional `detail` and `includeViews` (default false). The default `detail:"full"` returns the committed `snapshot`, including stored views. Use `detail:"summary"` for `summary` with model ID, name, revision, checksum and entity, relationship and stored view counts, without graph or geometry. Both modes can include computed `views`. |
| `diagram_get_model_profile` | `modelId`, optional `detail`, `typeIds`, and `maxBytes`. Returns the composed profile and model revision/checksum. Summary includes exact type identities, a digest, and usable drilldowns; selected `typeIds` return complete declarations. |
| `diagram_list_views` | `modelId`. Returns `views` with visible/hidden counts and lineage, `viewTypes`, and model revision/checksum. |
| `diagram_get_view` | `modelId`, `viewId`, optional page. Returns visible `view` occurrences, nodes before edges, plus counts, page, and model revision/checksum. |
| `diagram_resolve_view` | `modelId`, `viewId`, optional `format: text\|svg` and `maxBytes`. Returns a stable identity and bounded text summary; SVG adds a resource rendered from stored geometry. Rendering does not validate or approve the architecture. |
| `diagram_find_in_view` | `modelId`, `viewId`, optional `kind: node\|edge`, `type`, `text` (up to 200 characters), and page. Returns visible `matches` with both object and occurrence IDs, plus model revision/checksum. |
| `diagram_find_model_objects` | `modelId`, same optional filters and page as `diagram_find_in_view`. Returns semantic `matches`, including objects hidden or absent in ordinary views, plus model revision/checksum. |
| `diagram_query_entities` | `modelId`, optional `type`, `text` (up to 200 characters; case-insensitive label substring) and `limit` (same default and bounds as a page). Returns `entities`, `total`, `truncated`, and model revision/checksum. |
| `diagram_get_object_usage` | `modelId`, `objectId`, optional `viewId` and page. Returns `usage` with per-view counts and a page of occurrence IDs and related object rows, distinguishing stored and visible occurrences; includes model revision/checksum. |
| `diagram_get_relationship_options` | Existing objects: `modelId`, `sourceId`, `targetId`, optional ports/view. Proposed types: `modelId`, `sourceTypeId`, `targetTypeId`, optional `edgeType` and `maxBytes`. Returns direct endpoint compatibility, directions, required properties and remaining checks. Existing view endpoints must be visible. Reverse means swap endpoints and their ports. |
| `diagram_explain_allowed_relationships` | `modelId`, `edgeType`, `sourceId`, optional `sourcePortId`, `targetId`, `targetPortId`. Omitting `targetId` checks every target; `targetPortId` requires `targetId`. Returns `targets` with `allowed` and optional `reason`; does not validate a property payload. For both relationship tools an omitted port means the node body. |
| `diagram_validate_model` | `modelId`. Returns `diagnostics` for the committed model. |
| `diagram_get_operation_schema` | Optional `kinds`, `sections` and `maxBytes` select exact schemas. Empty input retains all operation/layout/schema-view schemas and `maxOperations`. Includes a digest. The declarations match runtime validation; preview still evaluates refinements and profile rules. |
| `diagram_preview_changes` | `modelId`, original guards and ordered operations. A direct preview without `maxBytes` retains the legacy snapshot. `prepare:true` stores the exact batch in a bounded expiring cache and returns a compact summary and `changeSet.id` (32 KiB default). Explicit `maxBytes` bounds the serialized MCP result, including compatibility text, in either mode. A direct preview that does not fit returns `RESPONSE_BUDGET_TOO_SMALL`; retry with `prepare:true` or a larger budget. Neither form commits source or reserves a revision. |
| `diagram_get_prepared_change` | `modelId`, `changeSetId`, optional `includeOperations`, `offset`, `limit`, `maxBytes`. Reads retained metadata and exact operation pages with explicit oversized-operation reporting. |
| `diagram_get_change_receipt` | `modelId`, `requestId`. Reads the immutable committed receipt or `null`; missing receipts do not prove rollback when a journal requires recovery. |
| `diagram_plan_layout` | `modelId`, `viewId`, optional `options`. Returns a read-only `plan` and `changeSet` with the original guard. Use `preset:"route"` for connections only, or an explicit algorithm form. Default Schematic operation is `arrange-route`; `route-only` keeps node positions. Defaults also include `staggered`, `down`, spacing 72 (24–400), `routingSpace:"auto"`, `respectPins:false`, `preserveManualRoutes:false`, and type captions. Auto permits extra routing space for large diagrams; compact keeps the compact layout strategy. Optional `nodeIds` has 1–2,000 entries. Request-only `routingStrategy` accepts `separate`, `balanced`, `share-by-type`, or `share-all` for every finite algorithm and preset. Balanced defaults manual protection to true; see below. Other options are discoverable in the layout schemas. An empty plan does not need an apply call. |
| `diagram_get_schema_view` | `modelId`, optional `options`. Returns a derived `schema` type graph and model revision/checksum. Default `systemIds` selects the starting system, `[]` selects all; up to 32 system IDs or 120 type IDs. `includeUniversal` defaults to false. `text` is at most 200 characters. `nodeLimit` defaults to 72 (1–120) and `edgeLimit` to 240 (0–600). A same-type loop in this graph does not authorize instance self-edges. |

`options.algorithm` accepts `schematic` (default), `layered` (classic single-strip
levels), `layered-enhanced` (type-grouped grids), `radial`, `grid`, `circle`, or
`typed` with a compatible `layoutId`. Enhanced and typed layouts support
`layerWrapping`, optional `maxLayerSpan` (160–10,000 canvas units), and
`edgeLengthPriority` (`longest-first` or `total-first`). Requests that previously
sent `algorithm: "layered"` with wrapping or protection settings must use
`algorithm: "layered-enhanced"`. Use `diagram_get_operation_schema` with
`sections: ["layout"]` to discover the per-method schemas and specialized IDs.
See [compact layered layout](layered-layout.md) for a request example.

### Routing strategy and balanced connections

`routingStrategy` combines the standard no-sharing mode (`separate`), balanced
length/crossing selection (`balanced`), and the existing endpoint-sharing modes
(`share-by-type` and `share-all`) in one request option. It is available with every
finite algorithm and the `hierarchy`, `flow`, and `route` presets. Omit it to
preserve existing defaults and saved sharing preferences. Explicit contradictory
shape, sharing, or legacy crossing options are rejected.

To improve connections without moving nodes, use `options.preset:"route"`,
`routingStrategy:"balanced"`,
`connectionRouting:"perpendicular"`, `edgeOverlap:"none"`, and
`preserveManualRoutes:true`. Alternatively use `algorithm:"schematic"` with
`operation:"route-only"` in place of `preset`. Pass `nodeIds` to limit eligible
routes to connections incident to those occurrences. Surrounding nodes and fixed
routes remain constraints. Balanced requires perpendicular routing and no shared
segments. It defaults `preserveManualRoutes` to true; explicit false permits
rerouting authored paths.

Route-only requests propose only edge and caption geometry in the requested
view, preserving node bounds and saved layout preferences. For Auto layout,
select the desired preset or explicit algorithm with `routingStrategy:"balanced"`.
The planner proposes that algorithm's placement and normal settings, then balances
routes at the resulting positions. It accepts the combined proposal only when
the routing audit is complete and clear. Otherwise it discards the arrangement
and settings, retries routing at the original positions, and reports the reason.
Balanced requests reject `resetRoutes:true`
and a typed layout's `routeEdges:false`. Semantic endpoints, port bindings,
membership, and other views stay unchanged; explicit Smooth/Direct overrides
retain their shapes.

Clean isolated crossings can beat long detours; overlapping segments,
node/caption collisions, and ambiguous joins are rejected by shared geometry
checks. Unresolved edges and reasons remain separate from valid partial changes.
For Auto layout, `balancedRouting.beforeStage:"after-layout"` identifies metrics
measured after accepted placement and before the balanced routing pass. Compare
them with the corresponding after-routing metrics, not with the original drawing.
An original-position retry leaves `beforeStage` absent and uses current geometry
as its baseline; a partial proposal there contains route changes only.
Inspect the plan's diagnostics and before/after metrics before the guarded
preview/apply workflow. Prepared changes are available on supported native hosts;
if a file-backed host reports `PREPARED_CHANGES_UNAVAILABLE`, use standard preview
and apply the same operations with their original revision/checksum. Fixed
conflicts can remain even when no routing search failed; inspect the full-view
hazards and `invalidRoutes`, not only `unresolvedRoutes`.
`routingStrategy` is not persisted. The older `crossingPolicy:"balanced"` remains
a compatibility option for route-only requests; omitted/`"avoid"` retains the
established router. Use `routingStrategy` for new requests. See the [complete request
example](layout-actions.md#mcp-examples) and [routing contract](balanced-edge-routing.md).

## Write tools and guards

| Tool | Arguments and result |
| --- | --- |
| `diagram_create_model` | Unused `id`, `name` (1–200 characters, nonblank after trimming), optional `profileId` (default `universal`), `profileVersion` (up to 40 characters), and `sourceScope` (`project` or `isolated`). Returns a revision-zero `snapshot`. If model files were committed but projection failed, returns `committed: true`, `receipt: {modelId}` and `projection: {status: "blocked", code, message}`, with no `snapshot`. Resolve the projection issue and reopen that ID; do not retry creation. |
| `diagram_copy_model_with_unified_safe` | Source `modelId`, `expectedRevision`, `expectedChecksum`, unused destination `id` and `name` (1–200 characters, nonblank after trimming). Returns the new isolated `snapshot` and conversion `report`; does not edit the old model. Mounted native records or project-only source profiles cannot be copied into an isolated model: returns `SAFE_COPY_NATIVE_SOURCES` without creating a destination. |
| `diagram_apply_changes` | Either legacy `modelId`, original guards and `operations`, or prepared `modelId`, `changeSetId`, `requestId`. Prepared apply returns a durable source receipt separately from projection status and replays the original outcome for the same request. Both forms preserve the strict original base. May delete records/membership. |
| `diagram_flush_layout` | `modelId`. Flushes pending geometry in the same service before returning the committed `snapshot`; this can write even without `operations`. |
| `diagram_rebuild_index` | `storageId`. Reconciles derived indexes with filesystem sources and returns `status`. Does not edit source records but does write caches. |

Read `snapshot.document.revision` and `snapshot.checksum` from `diagram_get_model`, or the top-level `revision` and `checksum` returned by a single projection read. Supply both from the **same** original snapshot: `expectedRevision` is a nonnegative safe integer, and `expectedChecksum` is a lowercase 64-digit SHA-256 hex string. A batch contains 1–256 operations. For example:

```json
{
  "modelId": "architecture",
  "expectedRevision": 7,
  "expectedChecksum": "0000000000000000000000000000000000000000000000000000000000000000",
  "operations": [{ "kind": "createView", "viewId": "review", "name": "Review" }]
}
```

Replace the example checksum with the current token. Preview the full batch, review diagnostics, then apply with the **original**, not the proposed, token. A layout plan's `changeSet` contains the guard and operations; pass it together with the returned `modelId`. On `CONFLICT` or `COMMIT_OUTCOME_UNKNOWN`, read the current model before deciding whether to retry. Successful source commits may still return `snapshot.persistence.index: "pending"`; reconcile the index rather than repeating the edit. These diagram writes are atomic for cooperating readers; separate native source CRUD calls are not part of the same transaction.

An ordinary view owns occurrences and geometry, not the semantic objects. Deleting an occurrence changes only membership; changing view type preserves hidden stored occurrences. Use `cloneView` to clone an ordinary view's full membership or the complete `@all` view. A selected clone uses visible occurrence IDs, with selected edges bringing endpoints. `includeObjects` places existing semantic entities and relationships, including the endpoints of requested relationships. `@all` accepts geometry and routing, not ordinary view creation, deletion, rename or membership edits. `updateViewLayout` changes existing occurrence bounds, routes, settings or hints, not semantic objects. Universal `relates` is undirected, `depends-on` points from the dependent to its prerequisite, and `custom` requires `properties.verb`. Native port and profile rules still apply. For fuller input structure, use the operation schema discovery tool; use preview to check current graph constraints.

The dot-local skill provides [generated operation and layout schemas](../skills/dot-local/dot-local/references/diagram-operation-schemas.md).
Look up one operation or layout rather than requesting the full catalog; use exact discovery on the active host if its contract differs.

For a view-local edge patch, use `updateEdgeOccurrence` (`occurrenceId`) or
`updateViewLayout.edges` (map key). Use the saved edge occurrence ID in an
ordinary view and the semantic relationship ID for `@all`.

- Omit a field to preserve its stored value. Set `labelAppearance`,
  `labelPlacement`, `routing`, or `routeMode` to `null` to clear it. Use
  `routingPoints: []`, not `null`, to clear bends.
- An appearance or placement object replaces the whole stored object; resend
  any member you want to retain. A patch containing only `labelAppearance`
  does not change the backing route, its protection, or caption placement.
- Set `labelAppearance.mode` to `"hidden"`, `"label"` or `"type"` to override
  the view caption for one occurrence. Omit `mode` from the replacement
  appearance to inherit `layout.caption` while keeping other supplied styles.
- Set `layout.labelPosition` or `labelAppearance.position` to `"auto"`,
  `"auto-horizontal"`, `"auto-follow"` or `"auto-follow-background"`. The last
  preset follows the edge at zero curve offset. Clear `labelPlacement` to
  switch from custom to automatic positioning. `layout.labelAlignment` and
  `layout.labelBackground` provide the view defaults for `labelAppearance.alignment`
  and `labelAppearance.background`. Explicit styles override presets at their
  own level; occurrence settings take precedence over view settings.
- In `labelPlacement`, `basis: "curve"` makes `ratio` a fraction of visible
  arc length within the original run identified by `segment`. Omit `basis`
  for the legacy straight chord interpretation.

## Storage and table reads

| Tool | Arguments and result |
| --- | --- |
| `diagram_list_storages` | Optional page. Returns registered `storages` and their IDs, paths and model summaries. |
| `diagram_get_storage_status` | `storageId`. Returns `status` including source-of-truth paths, index generation/fingerprint and freshness, issues, sync and restart indicators. |
| `diagram_describe_index` | `storageId`, optional page. Returns available `tables` with primary keys, column types, and optional source-field metadata. Descriptions include base projections plus registered diagram/source types available in the current cache. |
| `diagram_query_index` | `storageId`, `table`, optional `columns`, `where` and page. Returns `table`, `columns`, primary-key-ordered `rows`, `offset`, `limit`, `status` for the queried generation, and current `freshness`. |

Use only table and column names returned by `diagram_describe_index`. Names match `[A-Za-z_][A-Za-z0-9_]{0,95}`; naming syntax alone does not grant access to a table. Omit `columns` to read the described columns, or provide 1–128 distinct names. `where` has at most 16 AND-combined filters, each with a `field`, an `op`, and possibly a `value` or `path`. There is no raw SQL, join, expression, or sort parameter.

Use a source table's `objectType` or a profile table's `system` and `kind` to identify it in the returned descriptions. A native type whose preferred `studio_source_*` name is already reserved uses `studio_source__*` instead. Profile table names can also be disambiguated when they would collide with an existing table name.

| Operator | Value |
| --- | --- |
| `eq`, `neq` | One column-compatible scalar. |
| `in` | 1–32 column-compatible scalars. |
| `gt`, `gte`, `lt`, `lte` | One number or string in a comparable column or JSON path. |
| `contains` | One string for a text column or JSON path. |
| `isNull`, `isNotNull` | Omit `value`. |

Scalars are strings (up to 4,096 characters), finite numbers, booleans, or null. `path` is restricted to JSON columns and has 1–12 segments: keys of 1–96 letters/digits/`.`/`_`/`:`/`-`, or integer array indices 0–100,000. The backend enforces declared data types and has a byte bound on result pages; narrow the page or columns if needed. For example, query `studio_views` with `columns: ["id"]` and `where: [{"field":"is_all","op":"eq","value":true}]` to find `@all`.

## Authoritative source records and errors

For types registered in the host's object facade, use `objects_definitions` to discover the full source schema; then use `<type>_list`, `<type>_get`, `<type>_create`, `<type>_update`, or `<type>_delete`, plus `objects_search` and `objects_relations` as needed. Edit native relation fields in the source schema, not diagram scalar properties or derived table rows. Update and delete use the **source object checksum**, not the diagram snapshot checksum. Native tools are scoped to the host's configured object store; listing a diagram storage does not retarget them.

For a secondary model's native sources, use the corresponding `storageId` from `diagram_list_storages`. The following tools accept registered IDs, never paths:

New models in a managed project share its native source scope by default. The
IDs of the models still select distinct views, revisions, and Studio tables.
Select `sourceScope: "isolated"` if a new model must have its own native records.
An explicitly mounted legacy host has no managed project scope; new models
there stay isolated. Unmarked existing storages and SAFe copies stay isolated.

| Tool | Additional arguments and effects |
| --- | --- |
| `diagram_get_source_schema` | Required `type`; returns the native encoded schema and relation guidance. |
| `diagram_list_sources` | Optional `type`, `offset` (0–100,000, default 0), and `limit` (1–200, default 50). |
| `diagram_get_source` | Required `type` and source `id`; returns Markdown, checksum, and partial-read metadata. |
| `diagram_create_source` | Required `type` and complete `object`; optional Markdown `body`. Creates in the selected storage. |
| `diagram_update_source` | Required `type`, source `id`, complete `object`, `body`, and current `expectedChecksum`. Replaces in that storage. |
| `diagram_delete_source` | Required `type`, source `id`, and current `expectedChecksum`. Applies the native lifecycle and diagram reference guards. |

Use native primary-project workflow tools for work that requires claims, task operations, or lifecycle transitions. Geometry-only edits, including auto layout, node movement, route edits, and view layout settings, preserve archived or missing placements in both saved views and the All layout. Their hidden positions, routes, hints, and membership remain available when the source returns. Other edits that could replace or remove retained view content still reject with `VIEW_HAS_HIDDEN_SOURCES`. Run `bun run doctor` from the project to back up and repair provably stale placements. Archived native sources remain protected and must be restored/unarchived. `bun run doctor --check` diagnoses without repair; see [storage doctor](storage-doctor.md).

Diagram-originated source edits check the projected capacity of models that share the record before saving. `PROJECTION_CAPACITY` means that the diagram cannot represent the proposed state. Native object tools do not inherit this limit. After commit, a returned snapshot comes from a fresh source observation and can include independent native edits. If the diagram projection cannot be returned, the source write returns `committed: true`, `projection: {status: "blocked", code, message}` and no `snapshot`. Create or update includes `receipt: {type, id, checksum}`; delete includes `deleted: true`. Do not retry a committed edit. Inspect the native record and repair or reload the projection separately.

A pending diagram journal returns `SOURCE_RECOVERY_REQUIRED` for model and Studio operations. Follow the [explicit recovery procedure](visual-editor.md#recover-an-interrupted-diagram-write); index rebuild does not settle a journal.

The native MCP input boundary applies configured repairs and reports them in `_meta["object-mcp/input-repair"].repairs`. This is transport input repair, not prospective source-file repair. Schema-level rejections can be reported by MCP before running a handler. Expected diagram failures are structured as `error: {code, message, details}`; stable codes include `CONFLICT`, `invalid_change_set`, and `invalid_structured_index_query`. Failed full-state preview is instead a successful tool response with `preview.valid: false` and domain diagnostics. Unexpected failures are reported as `INTERNAL` without internal exception details.

## Estimation subsystem

The full catalog also exposes eleven focused `diagram_estimation_*` tools for
creating and editing a three-point SP tree, moving/reordering its shared graph
nodes, calculating totals, validating completeness, and exporting JSON/YAML.
See [Estimation MCP tools](estimation-diagrams/mcp.md) for exact inputs, guards,
catalog/profile behavior, and examples. The same entities and relationships remain
available through all generic diagram operations.

## Model evolution and view reconciliation

These tools share prepared state with the editor's HTTP service. A preview made
through MCP can be applied through HTTP using the same exact plan and guards.
See the [workflow guide](model-evolution.md) for ownership, layout, native-source,
snapshot coverage, and recovery behavior.

| Tool | Arguments and result |
| --- | --- |
| `diagram_get_view_update_status` | `modelId`, optional `viewIds` (1–64). Reads policy, pause state, conservative freshness, and ownership counts. Does not evaluate queries. |
| `diagram_preview_view_updates` | `modelId`, `viewIds`, optional original `expectedRevision`/`expectedChecksum`, `mode: sync\|add-only`, `placement: place-new\|preserve\|arrange-affected\|rebuild`, `decisions`, and staged `sources`. Returns a read-only `result` with `id`, original guards, per-view ready/blocked results, reasons, metrics, and exact operations. |
| `diagram_apply_view_updates` | `modelId`, `planId`, stable `requestId`, optional ready `viewIds`. Commits the exact prepared result and returns snapshot, actual before/after receipt/inverse, and `replayed`. Retries use the same request ID. |
| `diagram_get_view_update_history` | `modelId`, optional `receiptId` or `limit` (1–100). Lists recent activity or reads an exact receipt. Pending recovery does not imply rollback. |
| `diagram_revert_view_update` | `modelId`, `receiptId`, new stable `requestId`. Restores only the affected views if they still match the receipt; unrelated later model edits are retained. |
| `diagram_get_model_change_recipes` | `modelId`, optional `scenarioId`. Returns applicable recipe descriptors, object-selector candidates, and the target revision/checksum. |
| `diagram_preview_model_change` | `modelId`, optional `scenarioId`, required target guards; supply either `recipeId` plus `values` and optional `version`, or `operations` (1–256). Returns layered differences, exact operations/native patches, diagnostics, and an expiring `previewId` when valid. |
| `diagram_apply_model_change` | Same target and guards plus `previewId`. Applies the prepared authored or supported native change. Check `committed` and `projection`; do not repeat a committed native write because projection is blocked. |
| `diagram_capture_snapshot` | `modelId`, original guards, `name`, `scope: {kind:"model"}` or `{kind:"view",viewId}`, optional `note`. Persists immutable captured data and returns identity, checksum, and coverage. |
| `diagram_list_model_states` | `modelId`. Lists snapshot and scenario summaries with coverage scope. |
| `diagram_get_model_state` | `kind: snapshot\|scenario`, `stateId`, optional `includeDocument`. Default returns metadata/coverage; `includeDocument:true` returns the captured model, vocabulary, and native payload. Never fills missing history from live sources. |
| `diagram_create_target_scenario` | `snapshotId`, `name`. Creates an isolated editable target preserving baseline object IDs; returns scenario revision/checksum. |
| `diagram_compare_model_states` | `before` and `after`, each a live `{kind:"live",modelId}`, snapshot `{kind:"snapshot",snapshotId}`, or scenario `{kind:"scenario",scenarioId}` reference. Returns semantic, membership, geometry, and definition differences with comparison-scope warnings. |
| `diagram_preview_scenario_merge` | `scenarioId`, optional paired live guards and paired scenario guards, optional `resolutions` keyed by conflict ID. Returns common-baseline comparison, explicit conflicts, and a prepared change only when valid/resolved. |
| `diagram_apply_scenario_merge` | `scenarioId`, `previewId`, required live `expectedRevision`/`expectedChecksum` and `expectedScenarioRevision`/`expectedScenarioChecksum`. Applies exactly the reviewed target, preserving independent current changes. |

All mutation tools are annotated as writes. Status, catalogs, preview, history,
artifact reads, and comparison are read tools. Preparing a review can write
bounded disposable/recovery metadata, but does not mutate canonical model data.

Snapshot `viewId` also accepts `@all`, capturing the observed graph and saved
All-model layout without unrelated ordinary views. Snapshot/scenario names allow
1–200 characters after trimming.

Large read tools accept `maxBytes` from 4,096 to 1,048,576 bytes, defaulting to
131,072. Their complete result is admitted or rejected; historical models and
review arrays are not silently truncated to fit. Use a narrower view/change or
increase the explicit response budget. HTTP additionally supports full captured
state reads subject to artifact limits.

`decisions` is a map from view ID to membership choices such as
`keepEntityIds`, `keepRelationshipIds`, `excludeEntityIds`,
`excludeRelationshipIds`, `unexcludeEntityIds`, and
`unexcludeRelationshipIds`. `removeIncidentManualEdges` explicitly authorizes
removing manual connection placements when their endpoint is excluded; it does
not delete canonical relationships. Read the operation schemas for exact limits.

Three-way conflict choices are `{choice:"current"}`, `{choice:"scenario"}`, or
`{choice:"baseline"}`. The API also supports an explicit custom resolution with
`{choice:"custom",value:...}` or `{choice:"custom",delete:true}`. Recheck after
changing a resolution; an outdated conflict ID is rejected.

Native edits stay inside the source authority boundary. The initial native
adapter admits one guarded owning source record per commit, and rejects mixed
native/authored or multi-record native batches. Snapshot/scenario persistence
does not turn projected native objects into independently editable live copies.
