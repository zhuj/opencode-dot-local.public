# Balance and verify routes

Use live schemas and the mounted profile. For other operations see the [recipe index](recipes.md).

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
