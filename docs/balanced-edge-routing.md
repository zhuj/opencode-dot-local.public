# Balanced edge routing

Balanced routing makes relationships traceable without unnecessarily long
crossing-avoidance detours. It is an opt-in strategy shared by the editor, HTTP,
and MCP planners, available after Auto layout or without moving nodes. Use the
[layout action](layout-actions.md#balanced-routing)
or the repository's `dot-local-diagrams` skill routing recipe.

## Motivation

In the motivating knowledge graph, vertically stacked memory cards had edges
sharing a vertical line and passing through intervening cards. Eliminating every
crossing separated the lines but sent several routes far around the perimeter.
A manually routed alternative retained all 22 nodes and 21 relationships,
reduced total length from 22,793 to 16,262 diagram units (29%), and allowed 12
clean crossings without shared segments, node intrusions, or caption collisions.
The longest affected route fell from 4,040 to 977 units.

Those measurements describe the supplied manual example. They are neither an
implementation benchmark nor numerical targets for every graph. A line segment
shared by several relationships makes endpoints ambiguous; an isolated transverse
crossing can leave both relationships easy to follow.

## Request and compatibility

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

This example arranges the hierarchy, then balances its connections at the new
positions. The same strategy works with Flow and every explicit finite
algorithm: Schematic, Layered, enhanced Layered, Radial, Grid, Circle, and typed
layouts. It keeps the chosen placement algorithm. For connection-only repair,
use `preset:"route"` or `algorithm:"schematic", operation:"route-only"` instead.

`nodeIds` optionally selects occurrences for the layout scope and connections
incident to them. Omitting it means the entire view. MCP requests do not inherit
browser filters. Balanced requires perpendicular routing and no shared endpoint
runs; conflicting explicit shape/sharing options, `resetRoutes:true`, and typed
`routeEdges:false` are rejected.

`routingStrategy` is a request option, not a persisted view preference. Its four
values are `separate`, `balanced`, `share-by-type`, and `share-all`; see the
[strategy mapping](layout-actions.md#routing-strategy). Omission preserves the
existing defaults and sharing preferences. Existing layouts are not migrated.
The older `crossingPolicy:"balanced"` remains a compatibility option for
route-only requests. Explicit Smooth/Direct edge overrides keep their styles.

In Auto layout, choose **Routing strategy → Balanced routes**. This selects and
locks **Automatic perpendicular** and enables **Preserve manual routes**. One
dropdown replaces the separate overlap and crossing controls. The API also
defaults manual protection to true for balanced requests. Set
`preserveManualRoutes:false` or uncheck the existing protection control only when
authored routes may change.

Route only changes edge and caption geometry in the requested view while keeping
node positions, sizes, and saved view settings unchanged. Auto layout proposes
the selected algorithm's placement and normal settings, then balances routes at
those positions. It accepts that combined proposal only when the routing audit
is complete and clear. If the arrangement cannot support valid balanced routes
or would move protected attachments, the planner discards its node and settings
changes and retries routing at the original positions. The preview explains that
the nodes and settings were kept. Both workflows preserve semantic endpoints,
port bindings, membership, and other views, and use revision/checksum guards.

## Geometry contract

| Geometry | Balanced requirement |
| --- | --- |
| Node body, visible ports, and exterior captions | Remain obstacles with the requested node-to-edge clearance. A route may meet only its own attachment points and must not re-enter its own body, a port, or its exterior caption. |
| Shared segment | Reject every positive-length common run, including diagonal runs and backtracking. |
| Common fixed port | Permit the exact endpoint while requiring separate immediate departures; never move the named port to create room. |
| Free body attachment | Use distinct attachment positions and nearby lanes where needed. |
| Clean crossing | Require an isolated transverse interior intersection at least 30 degrees, clear of markers, bends, and captions. |
| Ambiguous intersection | Reject T-junctions, coincident multiway joins, endpoint/bend intersections, and near-parallel collisions. |
| Parallel runs | Apply the requested edge-to-edge spacing; do not extend that prohibition to the point of an allowed crossing. |
| Captions and annotations | Try another position for the relationship caption on the same route. Include multiplicity and influence text in collision checks; never hide a label or relationship to make a route pass. |
| Endpoint markers | Reserve conservative marker footprints, including both the editor's named-port normal and SVG export's path tangent. |
| Rendered path | Check renderer-derived anchors, port geometry, and rounded segments, not only the stored waypoint polyline. |

Obstacle envelopes are conservative rectangles around node bodies, displayed
port tabs, and supported exterior content such as BPMN event captions. They are
not exact outlines for every notation. Endpoint attachment checks additionally
respect ellipse, junction, diamond, and octagon outlines so a legal attachment
does not fail solely because it lies inside that shape's bounding rectangle.
Rounded and smooth curves are flattened with a bounded error; proximity within
that uncertainty is rejected. Genuinely curved intersections are not classified
as clean crossings. A Bézier segment on a straight run can qualify because its
rendered geometry is straight.

Protected and out-of-scope routes participate in these checks. If existing fixed
geometry is invalid or leaves no feasible departure, report the constraint and
retain the protected route. A retained invalid route is not counted as repaired.
Consequently, a proposal can report zero failed searches while the visible view
still has fixed geometry conflicts; read the complete-view metrics and warnings.

## Finite route cost

Reject invalid candidates first. Among valid candidates compare rendered length
plus bend, clean crossing, and congestion costs in equivalent diagram units.
Do not minimize crossing count lexicographically before length. A crossing has a
finite cost so a modest crossing-free alternative wins while a long perimeter
detour can lose to a short, clean crossing. Closely clustered and low-angle
crossings require greater cost than isolated right-angle crossings.

The defaults live in `BALANCED_ROUTING_DEFAULTS` in
`src/diagrams/balanced-route-geometry.ts`:

| Parameter | Default | Meaning |
| --- | --- | --- |
| Bend penalty | 24 | Equivalent length per bend. |
| Crossing penalty | 80 | Base equivalent length for a clean 90-degree crossing. |
| Crossing angle cost | `80 × (1 + (90 − angle) / 60)` | Increase the cost to 160 at the permitted 30-degree minimum. |
| Crossing cluster distance / penalty | 36 / 40 | Add 40 units for each pair of nearby clean crossing points less than 36 units apart. |
| Minimum crossing angle | 30 degrees | Reject lower-angle intersections. |
| Crossing feature clearance | 18 | Keep crossing points clear of bends and endpoint/marker reserves. |
| Caption clearance | 3 | Expand caption collision bounds. |
| Curve subdivision tolerance | 0.05 | Bound flattening error when checking the renderer's rounded or smooth curves. |
| Curve preparation caps | 14 subdivisions deep / 8,192 pieces per route | Fail explicitly if the tolerance cannot be established within these bounds. |
| Search work limit | 12,000,000 | Deterministic work units for candidate search, refinement, and its final validity sweep. Refinement stops at 90% to reserve work for that sweep. |
| Saved-render audit work limit | 12,000,000 | Separate work budget for reconstructing attachments from proposed saved bends and auditing the final visible geometry. |

At these base weights, one additional right-angle crossing trades against 80
units of route length, and two additional bends cost 48 units. These preferences
apply only after hard geometry validation; they never permit an overlap or
collision. Calibration uses both sides of the trade-off: a modest crossing-free
alternative should beat the crossing, while a substantially longer perimeter
alternative should lose. The manual example's crossing count is not a parameter
in this calculation.

The search considers simple connections, local tracks around obstacles and busy
attachments, and wider alternatives. Deterministic ordering and bounded
refinement reduce avoidable routing-order detours without promising a global
optimum. Existing valid geometry remains a candidate; keep it when changing it
offers no benefit.

After selecting candidates, the planner resolves displayed ports again from the
proposed saved bends. The separate rendered audit checks the resulting paths
against all retained routes. An invalid proposal is removed and its original
route restored; the audit repeats because restoring that route can invalidate
another proposal. Exhaustion is explicit and the affected proposal is withheld.
These finite checks do not promise a globally shortest layout or a feasible
answer for every dense arrangement.

## Preview, apply, and evidence

`diagram_plan_layout` returns a proposal and the original revision/checksum; it
does not save or allocate a prepared change ID. Preview its exact operations with
the original guards. Where prepared changes are supported, use `prepare:true`
and apply the reviewed `changeSet.id` with one logical request ID. File-backed
hosts can return `PREPARED_CHANGES_UNAVAILABLE`; use their standard guarded
preview and apply the exact same operations with the original revision and
checksum. The HTTP equivalents are the model's `/preview` and `/changes`
endpoints. A stale base requires a new plan against the new snapshot. After
saving, read the intended view and render its stored geometry.

The editor enables balanced **Apply** only after a current completed preview,
for both arrangement and route-only work. Errors or stale previews require a new
preview. A partial route-only proposal identifies the valid changes and unresolved
edges and uses **Apply valid routes**. This can also be the result of retrying at
the original positions after an unsuitable arrangement is discarded. The failed
arrangement is not partially applied. An empty partial proposal cannot be applied.
For an accepted arrangement, review the node movement as well as the routing result.

Inspect warnings and unresolved edge IDs separately from the valid partial
proposal. Failure to find a valid route within the budget must remain explicit.
Applying valid changes does not prove that retained unresolved or protected
geometry satisfies the routing contract.

Compare before/after metrics on the same nodes, relationships, and visible
context: total rendered length, clean crossings, overlaps, node and caption
collisions, unresolved routes, and runtime. Include counts of invalid crossings,
self-intersections, spacing violations, and `invalidRoutes` when evaluating
geometry hazards. `unresolvedRoutes` counts failed routing searches;
`invalidRoutes` identifies malformed, degenerate, or capped geometry, including
unsearched input. Those counts are independent. If a route cannot be completely
measured within the geometry bounds, its recorded length can be incomplete and
must not be treated as a valid comparison baseline.
Distinguish a synthetic regression fixture from the supplied manual example.
Neither a low crossing count nor a short total length alone establishes success.

For Auto layout, `balancedRouting.beforeStage:"after-layout"` means the routing
metrics start after the placement stage. The editor labels the comparison
**After placement → After routing**. Those values isolate the balanced routing
pass at the new positions; they do not measure the whole operation against the
original drawing. If arrangement was discarded and routing retried at the
original positions, `beforeStage` is absent and the preview reports that fallback.
Route-only comparisons start with the current geometry at unchanged positions.

Visual review is useful for reading comfort. Deterministic geometry checks in
shared code establish the routing constraints; instructions do not ask agents to
prove collision freedom by eye.

## Reproduce the synthetic comparison

Run the benchmark from the repository root:

```bash
bun scripts/benchmark-balanced-routing.ts
```

To retain the JSON report:

```bash
bun scripts/benchmark-balanced-routing.ts --output docs/performance/balanced-routing-measurements.json
```

Add `--svg-dir /tmp/balanced-routing-preview` to export `input.svg`,
`current-router.svg`, and `balanced.svg` for matched visual review.

The benchmark uses `alignedCardsFixture()` from
`src/diagrams/__tests__/fixtures/balanced-routing.ts`: 22 nodes and 21 relationships
in two aligned columns, a shared-source fan-out, horizontal source-reference
links, and an oversized card. It compares the input geometry, the existing
router, and balanced routing on the same visible view. The extra reference view
exists to verify that the operation does not affect other views.

This fixture reconstructs the described topology; it is not the original manual
drawing. Keep its measured results separate from the motivating 29% reduction.
Read feasibility counts alongside length: an invalid straight route through
several cards can be short without being a usable baseline. Runtime is an
observation of the executing machine; deterministic route selection does not
make elapsed milliseconds identical across runs.

The report records `qualityComparable` only when both routed results are complete
and have no measured hard geometry violations. Otherwise its raw length
difference is descriptive, not an improvement between equally valid diagrams.
`planningRuntimeMs` measures the planner, including initialization and its own
checks; `measurementRuntimeMs` times the separate audit of saved geometry. The
input has `status:"not-planned"`; an unresolved count of zero there means no
search has yet failed, not that its routes satisfy the geometry contract.

The report also contains two smaller calibration fixtures from
`src/diagrams/__tests__/fixtures/balanced-crossing.ts`: one compares a valid long
detour with a shorter clean crossing, and the other compares a clean crossing
with a similarly short crossing-free alternative. Both include the same fixed
context in their before/after metrics. Together they check that finite crossing
cost can select either result when appropriate.

## Recorded synthetic route-only results

The [recorded JSON report](performance/balanced-routing-measurements.json) was
produced with Bun 1.4.5 on Linux x64. These are measurements of the checked-in
synthetic fixtures, with lengths in diagram units. The aligned-card comparison
keeps all 22 nodes and 21 relationships, including the fixture's captions. These
recorded runs exercise route-only repair; they are not new measurements of the
placement-plus-routing workflow.

| Metric | Input | Existing router (`avoid`) | Balanced |
| --- | ---: | ---: | ---: |
| Total rendered length | 18,581.219 | 21,606.886 | 23,362.300 |
| Clean crossings | 0 | 38 | 9 |
| Shared-segment conflicts | 36 | 0 | 0 |
| Node collisions | 45 | 18 | 0 |
| Caption collisions | 72 | 7 | 0 |
| Invalid intersections | 36 | 13 | 0 |
| Parallel-spacing conflicts | 9 | 13 | 0 |
| Failed routing searches | 0 (not planned) | 1 | 0 |
| Planning time, ms | Not planned | 336.7 | 2,107.2 |

All three results have zero malformed/capped routes and zero self-intersections.
Conflict counts can include several interactions involving the same edge.
Balanced changes 10 routes and leaves the 11 already-clear horizontal links
unchanged. Its full-view audit reports no geometry hazards. It is 8.12% longer
than the existing router's result here, which retains collisions and an unresolved
edge. Accordingly, the report marks that length comparison
`qualityComparable:false`. This fixture demonstrates a complete traceable repair;
its raw length delta does not compare two valid drawings. The motivating manual
29% reduction remains a separate observation.

Review the matched SVGs: [input](performance/balanced-routing/input.svg),
[existing router](performance/balanced-routing/current-router.svg), and
[balanced](performance/balanced-routing/balanced.svg).

Both smaller calibration comparisons are valid before and after, with zero
overlaps, node/caption collisions, ambiguous intersections, spacing conflicts,
invalid routes, or unresolved searches:

| Calibration | Total length before → after | Clean crossings | Bends | Finite cost before → after |
| --- | ---: | ---: | ---: | ---: |
| Long detour versus crossing | 3,011.408 → 1,800.000 | 0 → 1 | 2 → 0 | 3,059.408 → 1,880.000 |
| Comparable crossing-free alternative | 882.815 → 895.704 | 1 → 0 | 4 → 1 | 1,058.815 → 919.704 |

The first comparison shortens the complete view by 40.23%; its unchanged
900-unit protected edge is included in both totals. In the converse case,
12.889 extra length units remove one crossing and three bends, lowering cost.
These two outcomes calibrate the finite weights in opposite directions. The
calibration fixtures define no captions; the larger aligned-card fixture checks
caption visibility and collision handling.
