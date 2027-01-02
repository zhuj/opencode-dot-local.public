# Layout actions in the editor and MCP

The editor and `diagram_plan_layout` use the same finite planners. A new view now opens with Schematic arrange-and-route settings, matching the API default, instead of opening with classic Layered position-only placement. Explicitly saved classic Layered, Schematic, enhanced Layered, and compatible specialized layout choices remain the initial choice in All layout options.

## Choose an outcome

The layout dialog starts with the goal and its main controls: scope, direction, relationship order, the three minimum distances, roots, the view's default edge shape, **Routing strategy**, and protection of pins, manual connections, and groups. **Respect pinned nodes**, **Preserve manual routes**, and **Preserve groups and swimlanes** default on for ArchiMate presets and typed ArchiMate layouts, off for other layouts; choosing **Balanced routes** enables manual-route protection. Algorithms, layer spacing, relationship roles, wrapping, captions, and other detailed controls are under **Advanced options**.

| Action | Result |
| --- | --- |
| Tidy hierarchy | Arrange semantic levels and update connections using their effective shapes. Automatic perpendicular connections use obstacle routing. A saved compatible specialized layout, or the only compatible specialized layout, is used when available. Ambiguous specialized choices remain explicit in Advanced options. |
| Flow | Align levels according to the selected relationship order, initially target → source, and update connections using their effective shapes. Annotation and identity links do not become hierarchy constraints. This changes presentation roles, not model relationships or arrows. |
| Connections | Update connections without moving or resizing nodes. Automatic perpendicular connections route around node bodies and displayed named ports; Smooth and Direct retain their shapes. Choose Balanced routes to separate overlapping lanes without forcing large detours. One selected node is a valid scope and updates its incident relationships. |
| Live hierarchy | Start a continuous directed layout only after pressing **Start hierarchical live layout**. Direction and spacing carry into the live controls. Finite previews are cancelled when switching to this goal. |

Static previews are read-only. Applying uses the existing guarded change-set path and is undoable. Opening the dialog, changing its goal, or cancelling does not write a layout.

When a temporary filter is active, finite layout defaults to **Filtered diagram**, passing explicit visible and context occurrence IDs to the planner. Hidden nodes stay fixed and remain obstacles for routing. **Entire view (including hidden nodes)** is an explicit alternative. Empty or unavailable visibility never falls back to the whole view, and a scope too small to arrange blocks apply instead of silently widening. Connections accepts one node. The preview includes fixed surrounding context. Live layout retains its whole-view behavior and states that it includes nodes hidden by the temporary filter before starting.

Classic Layered, enhanced Layered, Radial, Grid, and Circle remain available for explicit position-only work. Choosing **Balanced routes** adds balanced routing after the selected algorithm places nodes. Specialized layouts can run with routing disabled when a non-balanced strategy is selected.

## Review and fix an ArchiMate view

Choose **Layout → Review layout**. This reads the whole view, including hidden
context. **Locate** selects the reported occurrences, not every copy of an object.
**Preview fix** is offered for some findings. Review separately from model validation:
a reversed sequence may be a loop, not a wrong relationship. A shared domain is
not an instruction to assign one. The 20/40 element thresholds are guidance.
Check the title, legend, intended audience and print legibility yourself.

Select nodes in a saved ArchiMate view to see layout fixes in **Layout** and the
command palette. Stop live layout and finish pending edits first. Preview a change,
then apply it as one undoable operation or cancel. Pins, manual endpoints (including
saved bends without an explicit route mode) and existing enclosures constrain proposals.
**Highlight dependencies** selects providers recursively without writing.

| Action for `diagram_plan_layout_fixes` | Selection and effect |
| --- | --- |
| `size-peers`, `align-domains` | Match selected same-type maxima, or align by recorded allocation and aspect. Ambiguous allocations stay shared. |
| `distribute-x`, `distribute-y` | At least three nodes. Keep the minimum gap and respect pins. |
| `straighten-path` | One directed Triggering chain, without forks, cycles or disconnected nodes. |
| `reduce-crossings` | Select a crossing endpoint and peers in the same row or column. Tries up to 12 swaps, with at most 20 selected nodes, 80 total nodes and 100 connections. |
| `repair-connections` | Reroute automatic connections incident on the selection. Repaired edges that inherited Direct or Smooth get a perpendicular override. View defaults, manual paths and nodes stay unchanged. |
| `tidy-container`, `fit-container` | Select one populated frame. Pack its members, or explicitly resize the frame around them. |
| `capability-tiles`, `nest-members` | Arrange selected capabilities in equal sibling tiles, or nest recorded members. No new links. Reject ambiguous appearances, cycles, multiple selected owners or more than three levels. |

Call `diagram_review_layout` with `modelId` and `viewId`. Check `report.complete`
and `report.omitted`. The report returns at most 100 findings. Geometry analysis
stops above 500 nodes, 250 edges or 1,500 saved bends. A second budget caps
comparisons of rendered segments, including flattened curves. An incomplete
review cannot authorize a fix. A finding’s optional `fix`
provides `action` and `nodeIds` for `diagram_plan_layout_fixes` with those same
model and view IDs. Inspect the guarded `changeSet` and `readability` before applying.
For other operations, add `reviewViewId` to a non-prepared `diagram_preview_changes`
request to compare an existing view when its base checksum is still current.
Creating, deleting or replacing the requested view returns the normal preview without a comparison.
Reading these previews does not schedule automatic view updates.

## Preserve groups and swimlanes

Enable **Preserve groups and swimlanes** to keep group boundaries and membership
while rearranging nodes inside each group. The API equivalent is
`preserveGroups:true` on an arranging preset or any finite algorithm. It is an
optional request setting, on by default for ArchiMate arranging presets and typed ArchiMate layouts, and is never saved as a view preference.
The checkbox keeps its choice when switching finite presets or algorithms.
**Connections** already keeps every node fixed, so the checkbox is disabled and
omitted from route-only editor requests. Live layout does not use this option.

The option works with existing enclosing frames in the requested view. A semantic
owner becomes a frame when its occurrence already encloses an assigned member;
an ordinary parent card beside its children remains a card. Native group,
pool, lane, process, and sub-process shells can be frames even when empty. Layout
does not turn every hierarchy link into a group, create new frames, resize them,
or reparent objects. Unowned occurrences already enclosed by a native shell can
be protected by that existing geometry without creating semantic membership.

Frame positions and sizes, nested boundaries, and swimlane rails stay fixed.
Only members originally enclosed by those frames are arranged within their
existing content area, clear of titles, symbols, and visible ports. Semantic
children shown outside remain ordinary linked nodes. Scope, pin protection, and
manual-route protection still apply. Members with several owners must satisfy all applicable boundaries;
ambiguous duplicate appearances or cyclic ownership produce warnings instead
of an arbitrary reassignment. Each membership region uses the selected finite
algorithm; its candidate may be translated as a whole to fit the available
area. The planner does not clamp individual nodes or substitute a different
algorithm. If the requested arrangement cannot fit safely, that region's
original geometry is retained and the plan explains the constraint. Inspect
the proposed changes and warnings before applying; a retained arrangement is not
a successful internal rearrangement. A completed group preview with no proposed
changes disables Apply; change the options or cancel. A failed final routing or containment audit
can discard the placement and settings and retry routing at the original
positions, with an explicit warning.

Frame presentation does not depend on the preservation checkbox. Expanded
semantic frames keep their subsystem outline and use an upper title
and icon band with a divider. Native BPMN pools and lanes keep their vertical
title rails. The canvas, layout preview, and exported SVG paint frames behind
connections and member cards, so a late-created parent does not cover its
children. Composition, aggregation, and equivalent ownership connections are
implicit when their member occurrence is wholly inside its assigned owning
frame: the canvas, graph previews, and SVG omit that connector. Moving the
member outside shows the connection again. This changes presentation only;
the relationship, occurrence, and saved route remain intact. Other connections
stay visible above the group background. The explicit **Show membership**
overlay remains available for inspecting membership. Other internal body
connections to an owner attach to its title region;
explicit named ports keep their bindings. Routing treats a group's interior as
available to its own members while reserving the header and unrelated groups.

The preservation request acts on graph occurrence geometry supplied to the
finite planner. Generated or refreshed graph views must already expose the
enclosing frames and their members. Generated table, matrix, kanban, and swimlane
lenses use their own renderer layout and have no freeform stored frame geometry.
A group-preserving request for those renderers returns no changes and an explicit
warning; it does not run a routing pass, reassign rows, or create graph frames
from a source tree. Layout does not
change the query, canonical owner fields, or generated membership. A read-only
embedded or schema preview remains read-only.

### Subsystem containment rules

Ownership follows the composed profile's exact types and declared source facts.
The implementation is shared in `src/diagrams/container-membership.ts` and
`container-presentation.ts`; BPMN scope resolution and native record descriptors
provide their additional owner facts. Names below are local vocabulary IDs;
use the actual composed IDs returned for a model.

| Subsystem or relationship family | Recognized owner or membership source |
| --- | --- |
| Modeled composition and aggregation, including ArchiMate | The relationship source owns the target. An enclosing occurrence is still required for a semantic owner to become a frame. |
| UML class | `owns-property`, `owns-operation`, and `has-parameter`: source owns target. An `association` with `aggregation:"shared"` or `"composite"` uses `aggregateEnd`, defaulting to the source. A plain association or self-association creates no containment. |
| Data type | `has-field`, `has-value`, and `has-variant`: source owns target. |
| Entity and relationship | `owns-attribute`, `owns-key`, `has-key-member`, `owns-foreign-key`, and `has-foreign-key-member`: source owns target. |
| Sequence | `has-lifeline`, `contains`, and `has-operand`: source owns target. |
| Planning, WBS, mind map, estimation | Respectively `contains`, `decomposes`, `parent`, and `parent-of`: source owns target. These facts do not automatically draw or resize an enclosing frame. |
| SAFe, Core SAFe, and AI-Native SAFe | `organizes`, `decomposesInto`, `containsStage`, and `includes`: source owns target. Accountability `owns` is not containment. |
| Use case and integration | `in-scope` and `queued-in`, respectively: the target is the owner. |
| Shared context membership | `member-of` and `context-member-of`: the target is the owner. A modeled `contains` edge is accepted only from an already recognized container. |
| BPMN | Declared `participantId`, `laneId`, and `processId` scope fields, plus the pool resolver's inherited process, lane, and attached-activity scope. Visual overlap does not rewrite these fields. |
| Native dot-local / Structree / memory / progress / tasks | Explicit containment metadata, or the registered source-slot descriptors whose kind is `contains` or `owns`. Source slots run member → owner, so their target owns the member. The explicit Progress work-item parent slot follows the same direction. Historical pins use the frozen descriptors. |

Ordinary dependencies, type references, DFD data flows, sequence lifeline
references, use-case includes/extends, generic verbs, palette categories, and
arrowhead appearance do not establish ownership. They may influence hierarchy
or display without becoming group membership.

## Direction and relationship order

**Direction** selects the physical layout axis: right, left, down, or up. **Relationship direction** selects which recorded endpoint comes first along that axis. ArchiMate presets and specialized ArchiMate layouts default to **Source → target** (`forward`). Elsewhere the default is **Target → source** (`relationDirection: "reverse"`). Choose **Source → target** (`"forward"`) to follow the recorded relationship order instead. For example, a rightward target-to-source layout places the target before the source, while the relationship's arrow keeps its original meaning.

An explicit choice for this operation takes precedence over the view's saved preference; the saved preference takes precedence over the default. Schematic relationship-role overrides retain their explicitly selected direction. Specialized layouts reflect their semantic arrangement according to the selected relationship order without changing dates, assignments, or semantic ranks. Explicit presentation roots take precedence for rooted generic placement.

These controls change presentation only. Source and target IDs, named port bindings, relationship types, and arrowheads remain unchanged. Standard route-only layout saves routing and caption preferences, not the placement algorithm, order or node spacing. Balanced route-only changes only edge and label geometry. A live session begins with the saved relationship order, and changing its controls changes that session's movement.

## Edge shapes, inheritance, and resets

A new view defaults to **Smooth** connections. A new edge uses **View default**, so it follows the view's saved shape. The view default is available in the layout dialog and **View → Connections**. Changing the shape in View saves automatically; the layout dialog saves its options when you apply the preview.

| View default | Inherited appearance |
| --- | --- |
| Smooth | Quadratic curves around the edge’s joints, joined halfway between consecutive joints. |
| Direct (straight) | Straight segments through the edge's control points. |
| Automatic perpendicular | Rounded right-angle segments, with automatic obstacle routing where the route is not protected. |

An edge with an explicit shape keeps that override when the view default changes or layout runs, unless you request a reset. In stored geometry, an absent `routing` means View default. Moving a node preserves the edge's shape choice and manual route protection; effective perpendicular paths can adjust their bends to follow the moved endpoints.

Editing bends preserves the shape and marks the route manual. Moving points on a Smooth edge retains its custom caption position and offset relative to the curve. On other edge shapes, editing bends clears custom caption placement. A plain caption drag marks the route manual. Hold Ctrl (Windows/Linux) or Command (macOS) at drag start to slide the caption along the visible edge without changing route protection.

Changing view defaults automatically saves them while retaining individual overrides and manual bends. Open **Reset edges…** below the defaults in **View → Connections** for whole-view commands:

| Action | Result |
| --- | --- |
| Reset all edge defaults | Restore shape, caption mode, position, alignment and background defaults. Clear custom caption positions but keep bends and manual route protection. |
| Reset all edge shapes | Remove every shape override so all edges borrow the view default. Keep bends, caption placement and appearance, and manual route protection. |
| Reset all edge label modes | Restore caption mode only. Keep shapes, bends, caption placement and styling. |
| Reset shapes and remove all bends | Remove shape overrides, bends and custom caption placement. Keep caption appearance. Return edges to automatic routing and create fresh perpendicular routes when that is the chosen default. |

These whole-view actions include edges hidden by a temporary filter. The selected-edge **Reset shape to View default** and **Clear bends & reset** perform the corresponding reset only on selected edges. Generic position layout's **Reset edge routes** (`resetRoutes: true`) clears overrides, bends, custom caption placement and manual route protection on relationships incident to its layout scope, including when the nodes are already arranged. It keeps caption appearance and does not reset unrelated relationships outside that scope. Balanced routing rejects `resetRoutes:true`; reset explicitly in a separate authorized operation if intended. These actions use guarded changes; Undo and Redo restore the saved geometry and settings.

## Distances and shared endpoints

| Control | Stored option | Default | Range |
| --- | --- | --- | --- |
| Node to node distance | `minimumNodeDistance` | 24 | 4–240 |
| Node to edge distance | `minimumNodeEdgeDistance` | 10 | 4–120 |
| Edge to edge distance | `minimumEdgeDistance` | 18 | 4–120 |

Distances use diagram units. Node separation includes visible port envelopes. Node-to-edge clearance applies to unrelated obstacles; an edge still attaches to its own endpoints. The two edge distances apply to automatic perpendicular routing, while Smooth and Direct retain their geometry. **Layer spacing** (`spacing`) is the preferred separation between hierarchy ranks or arranged rows; the node minimum remains a lower bound. Route only keeps node positions fixed, so it cannot improve node separation.

Distance changes in **View → Routing strategy** save automatically without rearranging nodes. Routing clearances can update existing automatic perpendicular paths. Layout uses the saved values unless explicitly overridden. A point crossing is a different quality issue; increasing distances alone does not guarantee a crossing-free drawing.

The saved `edgeOverlap` preference determines whether connections can share a
short run at a common endpoint. Both Auto layout and **View → Connections** expose
the single **Routing strategy** dropdown below. Separate paths and the two sharing
choices map to the existing saved preference. Balanced routing is a reviewed
operation rather than an automatically saved default.

## Routing strategy

Auto layout and **View → Routing strategy** use one **Routing strategy** dropdown in
place of separate overlap and crossing controls. In Auto layout it applies to
every finite algorithm and the Tidy hierarchy, Flow, and Connections presets.
It is not a live-layout control.

| Choice | `routingStrategy` | Behavior |
| --- | --- | --- |
| Separate paths (standard) | `separate` | Use the established router with `edgeOverlap:"none"`. |
| Balanced routes | `balanced` | Balance rendered length, bends, and clean crossings while rejecting shared segments. |
| Share near nodes by type | `share-by-type` | Allow short shared runs at common endpoints only when the relationship types match. |
| Share near nodes across types | `share-all` | Allow short shared runs at common endpoints for any relationship types. |

In **View → Connections**, the same choices appear in the same order, with
**Balanced routes…** indicating that it opens a preview. The other three choices
save the existing `edgeOverlap` values `none`, `by-type`, and `all`, respectively.
Balanced opens the **Connections** preset with node positions and sizes fixed;
it does not save a strategy selection or change the view's defaults. The panel
returns to its current saved or retained draft choice. Valid pending settings
finish saving before the preview opens; invalid input or a failed save must be
resolved first. With a temporary filter, the preview defaults to **Filtered
diagram** and offers **Entire view (including hidden nodes)** explicitly.

The standard choice does not promise a crossing-free diagram. The sharing
choices preserve the existing `by-type` and `all` behavior; they do not permit
arbitrary shared middle runs. Away from a permitted endpoint run, parallel paths
keep the requested gap. Fixed ports, protected manual paths, pins, or insufficient
space can make routing infeasible; inspect the preview's constraints.

The initial selection reflects the explicit strategy or saved sharing
preference. Omitting `routingStrategy` keeps existing defaults and inheritance.
The strategy is a request option, not a new saved view preference. The older
`crossingPolicy:"balanced"` API remains supported for route-only requests, but
new callers should use `routingStrategy` for both arrangement and route repair.

## Balanced routing

Choose **Routing strategy → Balanced routes** directly in Auto layout. Keep the
desired arrangement algorithm: balanced routing runs after its placement stage.
Choose **Connections** or Schematic **Route only** when node positions must stay
fixed, or open that preview through **View → Routing strategy →
Balanced routes…**. The editor selects and locks **Automatic perpendicular** for
Balanced routes, and the request uses `edgeOverlap:"none"`. Contradictory API
options are rejected, including `resetRoutes:true` and a typed layout's
`routeEdges:false`.

Choosing Balanced routes also enables **Preserve manual routes**; uncheck it
explicitly only when authored routes may change. The API defaults that protection
to true unless `preserveManualRoutes:false` is supplied. Explicit per-edge Smooth
or Direct overrides retain their shapes.

A clean crossing is an isolated transverse intersection at least 30 degrees,
away from endpoint markers, bends, and captions. Shared segments, near-parallel
collisions, and T-junctions are not clean crossings. Balanced routing applies
edge spacing to parallel runs while permitting the exact point of a clean
crossing. Valid candidates compete on rendered length plus finite bend,
crossing, and congestion costs. A similarly short crossing-free route should win;
avoiding a crossing does not justify an arbitrary trip around the perimeter.

The operation determines what can change. Route only changes the requested view's
route and caption geometry while preserving node positions, sizes, and saved
preferences. An arrangement proposes the selected algorithm's node placement and
normal layout settings, then balances routes at those new positions. The combined
proposal is accepted only when its routing audit is complete and clear. If the
arrangement would move protected attachments or retain unresolved routes or
geometry conflicts, its placement and settings are discarded. The planner keeps
the original nodes and settings and retries balanced routing at the current
positions, with an explicit warning. Neither
operation changes semantic endpoints, named port bindings, membership, or other
views. Only connections incident to the requested occurrence scope are eligible;
all surrounding geometry still constrains them.

For arranged layouts, balanced quality metrics use the labels **After placement**
and **After routing** (`balancedRouting.beforeStage:"after-layout"`). They compare
the routing pass at fixed new node positions, not the complete layout against the
original drawing. When arrangement is discarded, `beforeStage` is absent and the
comparison returns to the current positions. Route-only metrics likewise compare
the current routes with the proposal at the existing node positions.

Review geometry diagnostics and unresolved edge IDs before applying a preview.
A current completed preview is required for balanced **Apply**; stale or failed
previews must be refreshed. Route-only work, including a retry after an
unsuitable arrangement, can produce a partial proposal. It uses **Apply valid
routes** and identifies unresolved edges. The unsuitable arrangement is not
partially applied, and an empty partial proposal cannot be applied. A valid partial proposal does
not make an unresolved retained route valid. Fixed geometry can still have
conflicts when no eligible search failed, so inspect complete-view hazards too. The
planner never hides captions or relationships to reduce a conflict count. See
[balanced routing](balanced-edge-routing.md) for the geometry contract, finite
costs, and validation limits.

## Arrange from selected roots

Selecting roots and selecting the layout scope are separate decisions. **Arrange from here** starts with the selected node as a presentation root. Its default scope is the whole view, or **Filtered diagram** when a temporary filter is active. **Arrange selection** uses the selected nodes as the scope and retains automatic root discovery unless the user changes it.

For Schematic, explicit roots reuse the enhanced layered position planner, then run the existing Schematic router on those exact positions. Rooted connected components are ranked by relationship distance from the selected roots, in either relationship direction. Other components retain automatic roots. This intentionally replaces semantic band and role ordering for placement during this operation; relationship roles still guide connection routing. Relationships and arrow meaning remain unchanged.

Unselected nodes keep their exact geometry. Set `respectPins: true` to retain saved pins and `preserveManualRoutes: true` to retain authored bends and their endpoints. ArchiMate presets and specialized ArchiMate layouts protect both by default. Elsewhere pins default to unprotected; manual-route protection defaults to true for Balanced routes and false for standard strategies. Add `preserveGroups:true` when existing group and swimlane boundaries must remain fixed while their members are arranged. An unrelated entirely fixed component remains an obstacle; it no longer anchors a separate movable component and prevents otherwise feasible translations. A respected connected pin still anchors its component. Conflicting fixed geometry can prevent an arrangement, in which case the planner reports the constraint instead of moving protected objects.

## MCP examples

The options schema is discoverable with `diagram_get_operation_schema` and `sections: ["layout"]`. It includes `layoutActionOptionsSchema` and the Schematic `rootIds` option.

```json
{
  "modelId": "model",
  "viewId": "main",
  "options": {
    "preset": "hierarchy",
    "direction": "down",
    "relationDirection": "reverse",
    "connectionRouting": "perpendicular",
    "minimumNodeDistance": 24,
    "minimumNodeEdgeDistance": 10,
    "minimumEdgeDistance": 18,
    "edgeOverlap": "none",
    "spacing": 72,
    "rootIds": ["selected-occurrence"]
  }
}
```

Omitting `nodeIds` arranges the whole view. MCP does not inherit a browser-only temporary filter; pass explicit occurrence IDs to limit the scope. To route connections touching one selected occurrence without moving nodes:

```json
{
  "modelId": "model",
  "viewId": "main",
  "options": {
    "preset": "route",
    "nodeIds": ["selected-occurrence"]
  }
}
```

Presets resolve to the same options used by the browser. Omitted `relationDirection`, `connectionRouting`, all three minimum distances, and `edgeOverlap` inherit the saved view values; an unconfigured view uses forward for ArchiMate presets (otherwise reverse), smooth, 24/10/18, and none respectively. The explicit perpendicular choice in the first example requests obstacle routing without replacing per-edge shape overrides. Existing `algorithm` options remain supported. A preset and an explicit algorithm are separate request forms; they cannot be mixed ambiguously in one options object. All plans remain read-only and return revision/checksum guards for a later apply operation.

For shorter, traceable routes with clean crossings allowed:

```json
{
  "modelId": "model",
  "viewId": "main",
  "options": {
    "preset": "route",
    "routingStrategy": "balanced",
    "connectionRouting": "perpendicular",
    "edgeOverlap": "none",
    "preserveManualRoutes": true
  }
}
```

Use the returned original revision/checksum to preview the proposed operations,
then apply the exact reviewed change. Prepared changes are supported on native
hosts; file-backed hosts can use standard guarded preview/apply. This route-only
request does not save the routing choices as view defaults. The explicit form is
`algorithm:"schematic", operation:"route-only"` in place of `preset:"route"`.

For Auto layout with balanced routing after placement:

```json
{
  "modelId": "model",
  "viewId": "main",
  "options": {
    "preset": "hierarchy",
    "routingStrategy": "balanced",
    "connectionRouting": "perpendicular",
    "edgeOverlap": "none",
    "preserveManualRoutes": true
  }
}
```

The same `routingStrategy` option is available with explicit `schematic`,
`layered`, `layered-enhanced`, `radial`, `grid`, `circle`, and `typed` algorithms.
Arrangement requests retain their selected algorithm and normal saved placement
settings. `routingStrategy` itself is not persisted. Incompatible explicit
sharing, shape, reset, or routing-disable options are rejected.

Add `"preserveGroups":true` to an arranging example to retain existing enclosing
groups and swimlanes while applying that algorithm to their eligible contents.
It can be combined with Balanced routes and either manual-protection choice.
Omit it or use `false` for the established unconstrained placement behavior.
The request creates no ownership relationships and saves no group preference.

## Verification and limits

Regression coverage checks all four axes and both relationship orders, selected roots, meaningful removal of initial node overlaps, valid orthogonal routes around node obstacles, exact pin/manual-route preservation, single-node route-only scope, inherited and overridden edge shapes, scoped reset Undo/Redo, immutable previews, deterministic repeated plans, and browser/server option parity. MCP transport tests exercise every preset and schema discovery.

These actions reuse deterministic bounded planners; they do not call an LLM. Semantic constraints, fixed geometry, graph density, and nonplanar graphs can leave crossings or prevent a particular arrangement. The UI does not promise a crossing-free drawing for every graph. Preview warnings and the existing detailed quality controls remain available before apply.
