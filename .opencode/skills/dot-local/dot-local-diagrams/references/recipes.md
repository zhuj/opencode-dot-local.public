# Diagram operation recipes

The live MCP schemas and the model's composed profile are authoritative for syntax and types. In a source checkout, `docs/glsp-mcp.md` documents the tool contract; `src/subsystems/base` and `src/subsystems/mindmap` own the lightweight vocabularies below. These are dot-local conventions, not claimed implementations of external standards.

## Contents

- [Lightweight profiles](#lightweight-profiles)
- [Show existing objects in a view](#example-show-existing-objects-in-a-view)
- [Preserve groups and swimlanes](#preserve-groups-and-swimlanes)
- [SVG view export](#svg-view-export) and [presentation copy](#presentation-copy)
- [Balanced routing](#balanced-routing)

## Lightweight profiles

| Profile | Use | Keep distinct |
| --- | --- | --- |
| `mindmap@1.0.0` | Organize `topic` nodes with `parent` edges pointing **parent to child**. Use one root for a single mind map; the profile allows a forest. | Topic grouping is not causality, priority, or a native task dependency. |
| `universal@1.0.0` | Use `concept`, shared `annotation`, or a view reference using `properties.viewId`. `relates` is undirected, `depends-on` points to the prerequisite, `annotates` starts at an annotation, and `custom` requires `properties.verb`. | Use a qualified domain type when its meaning matters. A custom or universal edge is not a substitute for an unsupported domain relationship. |

IDs in the table are catalog-local. On a composed model, find the live type by its `systemId` and `localTypeId`, then use the exact returned `id` in queries and operations. Model IDs, native record IDs, semantic IDs and view-local occurrence IDs are different identifiers.

Use native Progress dependencies for real planning or queued work. Discover
`diagram_planning_link` for native planning links and the `tasks_*` tools for
queued-work relations and readiness. Universal `depends-on` is diagram-only;
it does not affect a task's lifecycle, readiness, claims or schedule.

The retired `dependencies@1.0.0` vocabulary is migration-only. For legacy
**diagram artifacts**, discover `diagram_planning_convert_preview` and
`diagram_planning_convert_apply`; review selected IDs, same-preview guards,
content and placement preimages, and any presentation loss before authorized
apply. For old **native** string-array `relations.dependsOn` files, discover
`progress_convert_preview` and `progress_convert_apply` instead. The CLI
doctor can repair native files; its diagram phase reports legacy artifacts and
can unpin unused retired secondary pins, but does not convert artifacts or
unpin primary or still-referenced pins.

## Example: show existing objects in a view

Use `snapshot.document.revision` and `snapshot.checksum` from one
`diagram_get_model` observation. Verify the semantic IDs, compatible view type
and absent destination ID. Inspect only the required operation kinds. For a
new view where notation already conveys relationship types and custom labels
are meaningful, include `updateViewLayout` with `settings.caption:"label"` in
the first preview if supported. This keeps authored labels without repeating
the type on every blank edge. Do not override an existing view preference or
hide the only way to distinguish relationships. This setting belongs to the
view, not the layout planner or a single edge style.

Automatic placement example for `diagram_preview_changes` (replace all fixture
values and supply `viewTypeId` on `createView` when a specific viewpoint is required):

```json
{
  "modelId": "architecture",
  "expectedRevision": 7,
  "expectedChecksum": "<checksum from the same snapshot>",
  "prepare": true,
  "operations": [
    {"kind": "createView", "viewId": "stakeholder-review", "name": "Stakeholder review"},
    {"kind": "updateViewLayout", "viewId": "stakeholder-review", "settings": {"caption": "label"}},
    {"kind": "includeObjects", "viewId": "stakeholder-review", "entityIds": ["existing-service"]}
  ]
}
```

For explicit placement, replace `includeObjects` with the following sequence.
Do not place an object twice accidentally.

1. If new semantic objects are authorized and needed, create entities before
   relationships. Reuse existing IDs; check `diagram_get_relationship_options`
   and required properties before constructing edges.
2. Add each `addNodeOccurrence` with `viewId`, `includeRelations:false` and an
   `occurrence` containing `id`, `entityId`, `x`, `y`, `width` and `height`.
   Give each occurrence its own ID. Size for labels before placing rows.
3. Add only the intended `addEdgeOccurrence` entries with `viewId` and an
   `occurrence` containing `id`, `relationshipId`, `sourceOccurrenceId` and
   `targetOccurrenceId`. Endpoints must match the relationship, not arrowhead
   appearance. Verify every included endpoint and meaningful custom label.
4. Follow [prepared changes](changes.md) for the exact batch. If planning needs
   a persisted view, read it back after authorized apply and [route from that
   new observation](view-workflows.md#scenario-custom-geometry-then-rerouting).
   Do not commit a draft just to enable planning.

## SVG view export

Discover `diagram_get_svg_capabilities` and read the requested view before
exporting. Use the model's registered ID and the exact saved view ID; `@all`
selects the model's All-view projection. For example:

```json
{
  "modelId": "my-model",
  "request": {"viewId": "main"}
}
```

Pass that input to `diagram_export_svg`. Optional `nodeIds` and `edgeIds` are
occurrence IDs from that view; include both endpoints of every explicitly
selected edge. Inspect `completeness`, diagnostics, and the manifest's view,
scope, revision, and checksum before handing off the `image/svg+xml` artifact.
Blocked results contain no truncated substitute. An export is read-only and
does not make source data or layout changes.

In the editor, the **Export view** icon beside Auto layout offers **Export SVG**
and **Export Mermaid…**. SVG includes the current logical view, including
off-screen members; a visibility filter limits its scope. Working exports
identify pending content in their filename and metadata. Check group
backgrounds, connections above those backgrounds, member cards, and captions
in the resulting image. Mermaid opens a scope and representation review before
downloading its source.

### Presentation copy

When a presentation artifact is requested, start from a complete, verified
export. Keep the native export unchanged. Use the [SVG frame](../assets/presentation.svg)
for a separate derivative, never as a renderer for a blocked export.

1. Set a meaningful title, accessible description, language edition, profile
   pin, model/view IDs, revision and checksum from the reviewed result. Label
   the copy as a derivative. Replace all example text and escape XML values.
2. Insert the exported SVG as a nested viewport at the marked position. Keep
   its `viewBox`, aspect ratio, definitions, styles, labels, geometry, IDs and
   arrowheads. Ensure frame IDs and styles do not collide or leak. Do not
   embed scripts, external resources or unsafe markup.
3. Use the heading band for actual sections or column names, the footer for
   a concise notation key and verified implementation identifiers. Adapt sizes
   to the content. Do not invent boundaries or imply a sequence by proximity.
4. Compare the result with the original manifest and drawing at delivery size.
   Check text bounds, contrast, group fills, joins and markers. Report the
   artifact path, source token, inspected scope and any unverified visuals.
   This does not edit the saved view or replace the authoritative export.

## Preserve groups and swimlanes

Use `preserveGroups:true` with an arranging preset or explicit finite algorithm
when existing group boundaries must stay fixed. Discover the option through
`diagram_get_operation_schema` first. It is optional, off by default, and never
saved as a view setting. Keep the user's chosen algorithm and routing strategy;
combine it with `routingStrategy:"balanced"` when balanced routing is requested.
Route-only already keeps all nodes fixed. The editor disables and omits the
group option for Connections and does not use it in live layout.

1. Read the complete view, original frame bounds, occurrence assignments, and
   source ownership from the same revision/checksum. Resolve exact composed type
   IDs. In a source checkout, consult `docs/layout-actions.md`, **Preserve groups
   and swimlanes → Subsystem containment rules**, for the shared mapping and its
   owner directions. Use the connected profile's metadata and native owner
   descriptors when a checkout is unavailable; do not guess from labels,
   dependency arrows, type references, or generic verbs.
2. Preserve existing enclosing frames. Do not turn every parent-child link into
   a group or pull outside children into a small parent card. Existing graph
   pool/lane frames use the same rule. Generated table, matrix, kanban, and
   swimlane lenses have no freeform stored frame geometry: a group-preserving
   request returns no changes and a warning, without routing or changing query
   membership. Honor scope, pins, and protected manual endpoints.
3. Inspect the returned operations and warnings. Frame positions, sizes,
   membership, and nested boundaries must remain fixed. Eligible enclosed
   members can move inside their original content regions, clear of headers,
   rails, symbols, and ports. Each region uses the chosen algorithm. If its
   candidate cannot fit, expect retained original geometry and a warning;
   do not substitute Grid, clamp individual nodes, or change membership to make
   the result fit. Report any discarded arrangement and retry at original
   positions explicitly.
4. Preview and apply the exact guarded proposal through
   [prepared changes](changes.md) when authorized. Read back the affected view
   and inspect its render: frames should sit behind connections and children,
   semantic owners should keep their title/icon band, and BPMN pools and lanes
   should retain their title rails. Ownership edges for members inside their
   assigned frame are implicit in the drawing; other relationships remain
   visible. A member outside its owner frame should show its ownership edge
   again. Do not delete source edges or saved routes to obtain this appearance.
   The explicit Show membership overlay can still expose membership for review.
   Verify that source relationships and other
   views are unchanged. Distinguish successful internal movement from regions
   whose geometry was retained.

## Balanced routing

Use this recipe when vertically aligned cards, shared departure lanes, or routes
through intervening nodes make a relationship difficult to follow. Preserve the
node arrangement unless the user also asked for placement changes. A point
crossing and an overlap are different: a clean crossing has two independently
traceable lines; a positive-length shared segment can hide which endpoint belongs
to which relationship. Do not send connections around the entire diagram solely
to eliminate clean crossings.

1. Read the intended view, its complete surrounding geometry, and the same-base
   model revision/checksum. Include displayed ports, oversized or embedded cards,
   captions, and protected paths. Discover `sections:["layout"]` with
   `diagram_get_operation_schema`; do not assume an older host supports balanced
   routing merely because it supports `edgeOverlap:"none"`.
2. Plan with `diagram_plan_layout`. Use the real model/view IDs; substitute visible
   occurrence IDs for an explicitly selected scope. Omitting `nodeIds` means the
   whole view, not a browser's temporary filter.

   ```json
   {
     "modelId": "architecture",
     "viewId": "stakeholder-review",
     "options": {
       "preset": "route",
       "routingStrategy": "balanced",
       "connectionRouting": "perpendicular",
       "edgeOverlap": "none",
       "preserveManualRoutes": true,
       "minimumNodeEdgeDistance": 10,
       "minimumEdgeDistance": 18
     }
   }
   ```

   Add `"nodeIds":["selected-occurrence"]` to reroute only incident connections.
   Surrounding nodes and fixed routes still participate in collision checks.
   Explicit Smooth/Direct overrides and protected manual routes retain their
   geometry. Use the existing shape/reset workflow only if changing those styles
   is also authorized.

   If the user also asked for arrangement, use `preset:"hierarchy"`, `preset:"flow"`,
   or the requested explicit finite algorithm with `routingStrategy:"balanced"`.
   The planner preserves that placement choice and balances routes afterward;
   do not substitute route-only when node placement is part of the task. This
   applies to Schematic, Layered, enhanced Layered, Radial, Grid, Circle, and typed
   layouts. Balanced requests reject `resetRoutes:true` and typed `routeEdges:false`.
   Add `preserveGroups:true` when the requested arrangement must keep existing
   enclosing groups and lanes; follow the group-preservation recipe above.
   An arrangement that would move protected attachments or retain routing
   conflicts is discarded together with its settings changes. The planner then
   retries routing at the original positions; report that outcome explicitly.
3. Inspect the returned plan, warnings, unresolved edges, and matched before/after
   metrics. Balanced routing rejects shared segments, node intrusions, ambiguous
   joins, and caption collisions before comparing route length, bends, and clean
   crossings. A clean crossing is at least 30 degrees and away from bends,
   endpoint markers, and captions. Parallel spacing does not forbid the point of
   an allowed crossing. Use the shared rendered-geometry checks; do not infer
   validity just from stored waypoints or from a crossing count of zero.
   For an arrangement, `balancedRouting.beforeStage:"after-layout"` means the
   routing comparison starts after placement; the UI labels the stages **After
   placement** and **After routing**. Do not describe that comparison as a
   measured improvement over the original drawing. If arrangement was discarded,
   `beforeStage` is absent and the comparison starts at the current positions.
4. Confirm the proposal affects only the requested view and authorized scope.
   Route only must preserve exact node positions, dimensions, and saved layout
   preferences. An accepted complete arrangement can apply the chosen algorithm's
   placement and normal settings with its audited routes. A partial retry at the
   original positions contains only route changes. Both preserve semantic endpoints, named port
   bindings, membership, and other views. Keep unaffected valid routes when
   rerouting offers no benefit. If search is incomplete, report each unresolved edge and
   reason separately from valid proposed routes. Retained fixed conflicts can
   remain even when no eligible search failed; inspect complete-view hazards and
   `invalidRoutes` as well as `unresolvedRoutes`.
5. Pass the returned `changeSet.operations`, `expectedRevision`, and
   `expectedChecksum` to `diagram_preview_changes`. The plan itself has no
   prepared change ID. Use `prepare:true` where supported, inspect the exact
   preview and diagnostics, then follow [prepared changes](changes.md) for the
   authorized apply and receipt recovery. For a file-backed host that reports
   `PREPARED_CHANGES_UNAVAILABLE`, use standard guarded preview and apply the same
   operations with the original guards. On a stale base, read and re-plan; do not
   replace the original guards while keeping the old proposal.
6. Read the saved view and render it with `diagram_resolve_view` using `format:"svg"`
   or the editor. Verify route/caption geometry against the proposal and retain
   any unresolved-edge qualification. Report total rendered length, clean
   crossings, overlaps, node/caption collisions, invalid and unresolved routes,
   and runtime from the same before/after fixture when available. Report missing metrics as
   unavailable rather than estimating them from the image.

Auto layout exposes one **Routing strategy** dropdown: **Separate paths
(standard)** (`separate`), **Balanced routes** (`balanced`), **Share near nodes by
type** (`share-by-type`), or **Share near nodes across types** (`share-all`). The
shared options permit only short common-endpoint runs. `routingStrategy` is a
request option, not a saved view preference. Balanced requires perpendicular
routing and `edgeOverlap:"none"`; contradictions are rejected. Manual protection
defaults to true for Balanced and can be explicitly disabled when authorized.
The older `crossingPolicy:"balanced"` remains compatible for `preset:"route"` or
Schematic `operation:"route-only"`; use `routingStrategy` for new requests.
Omitting both options keeps existing routing and overlap behavior. Do not
hide captions, remove relationships, change endpoints, or move nodes to make a
route-only result appear successful.

The motivating manual example retained 22 nodes and 21 relationships, shortened
total routes by 29%, and kept 12 clean crossings. Treat those observations as the
reason for balancing length and crossings, not as acceptance thresholds or
measurements of the current view.
