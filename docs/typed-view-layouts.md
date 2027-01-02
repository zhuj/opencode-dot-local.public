# Specialized layouts for typed views

Typed layouts arrange the existing occurrences of a saved view according to the
question that view is meant to answer. They change geometry and presentation
settings through the normal guarded layout operation. They do not fill the view,
create entities or relationships, change assignments or dates, or alter other
views.

## Use a specialized layout

1. Open a saved SAFe or ArchiMate typed view. Create its membership manually or
   use **Fill with existing objects** first.
2. Open **Layout → All layout options…** from the diagram toolbar.
3. For ArchiMate, choose a compatible purpose under **Readability first**, or expand **Advanced options** and choose **Algorithm → Specialized for this view type** for standard optimization.
   The description explains the arrangement and links to its research sources.
4. Adjust direction, relationship order, spacing, scope, and the view's default
   edge shape. The preview uses the same planner as
   the final application.
5. Keep **Respect pinned nodes** and **Preserve manual routes** enabled to
   protect existing presentation work. Both default on for ArchiMate, as does group protection.
6. Keep **Route connections** enabled to update automatic connections using
   their effective shapes. Perpendicular connections route around the new
   arrangement; Smooth and Direct retain their shapes. Disable it for a faster
   position-only arrangement.
7. Choose **Apply layout**. Cancel closes the preview without saving it.

For layouts that declare a layer axis, **Wrap wide layers** can place members of
one layer in several rows or columns. **Advanced connection layout** controls the
target span and whether maximum or total connection length has priority. The
preview reports whole-view and per-occurrence measurements. See
[compact layers and connection lengths](layered-layout.md) for the objective
ordering, eligible layouts, and interpretation limits.

Applying remains an explicit action. Creating a typed view, filling it, editing
its objects, refreshing a dynamic source, or changing its type does not
automatically rearrange it. Generic layouts remain available. An unconfigured
view still opens with its existing generic default rather than silently applying
a specialized algorithm. The **Tidy hierarchy** action can choose a saved
compatible specialized layout, or the only compatible specialized layout, after
the user explicitly opens that action and reviews its preview.

Auto layout retains its existing apply-before-preview behavior: Apply may start a
fresh calculation before the small preview has completed. The final calculation
uses the current view, and the normal layout task discards a result if the model,
geometry, or navigation changes before submission.

### Editor examples

The generated selector, explanation, controls, and actual layout preview in the
seeded verification model:

![Specialized process layout with direction, geometry protections, and preview](assets/typed-layout-dialog.png)

Saved results show a [branching process with performer and information
context](assets/typed-layout-process.png), an [application deployment
stack](assets/typed-layout-deployment.png), and a [SAFe PI board with recorded
team/iteration assignments](assets/typed-layout-pi-board.png). The
[390px dialog](assets/typed-layout-mobile.png) retains the Apply and Cancel actions
while its content scrolls.

## Catalog

The registry filters algorithms by the declared subsystem origin and local view
type. Composed/namespaced profiles use the same definitions. General and computed
All model views do not claim a subsystem-specific layout.

| Algorithm | Natural direction | Arrangement |
| --- | --- | --- |
| `safe.delivery-lanes` | Right | Organization, team/backlog/work/outcome columns and explicit team lanes |
| `safe.pi-board` | Right | Recorded PI/iteration columns crossed with explicit team lanes |
| `safe.work-breakdown` | Down | Existing work/backlog decomposition and separate context |
| `safe.outcome-evidence` | Right | Intent/outcome refinements, hypotheses, learning work, and evidence |
| `safe.governance` | Down | Direction/policy, governed work, review/evidence, risk, and supporting context bands |
| `archimate.process-spine` | Right | Triggering sequence with performers, information, and services around it |
| `archimate.organization` | Down | Organizational composition/aggregation and responsibilities |
| `archimate.realization-layers` | Down | Structure/role/behavior/service/information columns with explicitly allocated domain bands |
| `archimate.application-cooperation` | Right | Recorded provider/consumer relationships and their allocation context |
| `archimate.deployment` | Down | Application, artifact, hosting software/device, runtime, and connectivity tiers |
| `archimate.capability-map` | Down | Capability decomposition with strategy, resources, and realization context |
| `archimate.motivation` | Down | Stakeholder/driver, assessment, intended result, and requirement bands |
| `archimate.implementation` | Right | Explicit implementation Triggering sequence and adjacent deliverables |
| `archimate.consumer-stack` | Down | Consumers above services and providers, with accessed data to the side |
| `archimate.information-hierarchy` | Down | Wholes above parts, general concepts above specializations |
| `archimate.motivation-up` | Up | Recorded influence and realization toward results |
| `archimate.traceability` | Up | Separate serving and realization threads in columns |

View types can offer more than one useful arrangement. A Business view, for
example, can support organization, process, or realization questions. The actual
compatibility list belongs to each algorithm descriptor, and the same list drives
the UI and API checks.

The last four patterns require explicit selection or a saved choice. They do not
make an existing automatic hierarchy ambiguous. Capability tiles and nesting are
[selection helpers](layout-actions.md#review-and-fix-an-archimate-view), not whole-view
recipes: they can resize the selected rectangles.

## What the positions mean

SAFe delivery lanes use recorded ownership/delivery/backlog/assignment links.
Objective contribution and dependencies do not establish team ownership. Shared
and unassigned work stays in separate regions.

The PI board uses recorded planning assignments and timeboxes. Valid explicit
start dates order existing timebox columns. Missing or invalid dates use stable
identity ordering with a warning. Work assigned to multiple teams or conflicting
timeboxes stays visibly separate. Column widths do not represent duration, and
position is not a newly authored commitment. Header objects are existing PI,
iteration, and team occurrences; layout creates no synthetic model objects.

The ArchiMate process spine follows **Triggering**. Flow, Serving, Access, and
Assignment remain their own relationships. In this repository's ArchiMate 4
profile, generic behavior and roles do not intrinsically belong to an old
Business/Application/Technology layer. Realization layouts use recorded
allocation, with a shared area for ambiguous or absent allocation.

Categorical bands improve reading order without creating additional containment,
ownership, dependency, or deployment assertions. The research document records
the distinction between source guidance and these editor conventions.

## Geometry, protections, and limits

The common planner measures node bodies and displayed port envelopes. It packs
logical cells into nonoverlapping rows and columns without changing node sizes.
Multiple cards at one team/timebox intersection occupy stable slots. Matching
slots stay aligned across columns, including when another column has no card in
that slot. Different node sizes are centered in their measured row. Independent
chains stay on separate tracks; cycles are condensed for ranking and remain
visible. The subsystem ordering helpers keep semantic ranks fixed while
improving crossings and continuation alignment.

Direction selects the physical layout axis. Relationship direction defaults to
**Source → target** for ArchiMate. Elsewhere **Target → source** is the default and reflects the logical semantic arrangement relative to
that axis; **Source → target** retains forward ordering. An explicit operation
choice overrides the saved view value, which overrides the default. The catalog's
natural directions describe each template's forward arrangement. Labels, node
bodies, endpoint ports, and semantic arrow direction are not rotated or reversed.
Dates, assignments, ownership, and categorical coordinates still determine the
template's logical cells. Spacing ranges
from 24 to 400 diagram units. The shared geometry limits are 2,000 visible nodes
and 4,000 visible relationships. Typed layout has a shared five-second budget,
including its initial placement and routing; cancellation remains available.

Unselected nodes retain their exact bounds. **Respect pinned nodes** and
**Preserve manual routes** are on by default for ArchiMate, off for standard SAFe routing. Enable them to retain saved pins or
authored paths; preserving a manual route also fixes both endpoints. Retained
route corridors are treated as obstacles. If the arrangement conflicts with
protected areas, movable groups are placed beside them with a warning.

New views use **Smooth** as their default shape, and edges with **View default**
inherit it. Explicit per-edge shapes take precedence and remain unchanged during
layout. Automatic perpendicular routing uses bounded orthogonal searches after
the specialized placement; Smooth and Direct edges keep their shapes. Incomplete
attempts never become plans. If all available candidates
fail, the error suggests more spacing, releasing fixed routes, or turning off
connection routing. On budget expiry the best complete, verified candidate is
returned; if none exists the result has no operations and explains that the
current view is unchanged. Old absolute bends are never saved against an
unfinished arrangement.

The layout uses three saved minimum distances: 24 between nodes (range 4–240),
10 between nodes and automatic perpendicular routes (range 4–120), and 18 between
parallel edges (range 4–120). Layer spacing can add room between semantic levels.
**Use padding** is the default overlap policy. **Allow same type overlap**
permits short common-endpoint runs only for matching types; **Allow overlap** permits
those short runs for any types. Away from those runs, distinct parallel tracks
still require the requested gap. Fixed ports, protected manual routes, or limited
space can prevent full separation. A warning or unavailable complete route is
reported instead of silently changing an edge's shape or overwriting protected
geometry. The gap does not remove the possibility of point crossings.

With routing disabled, stale bends and segment-relative labels attached to moved
endpoints are cleared. Preserved manual routes remain unchanged. Existing routing
styles and semantic endpoint identities remain intact.

### Successive approximation and route quality

All seventeen subsystem algorithms use the same improvement loop:

1. Produce the initial semantic arrangement, measure node bodies and displayed
   ports, and protect pinned, unselected, and manual-route geometry.
2. Route a complete candidate. Later passes vary connection order and spacing
   without changing semantic ranks, team assignments, or timeboxes. Eligible
   layer algorithms also compare measured wrapping and compaction candidates.
3. Verify endpoint identities, outward terminal stubs, port clearance, finite
   coordinates, and node obstacles. Measure unwanted positive-length overlaps,
   self-intersections, crossings, bends, route length, and direction reversals.
   Length summaries retain maximum and total values for the full route set and
   for each occurrence's incident connections.
4. Post-process routes with valid shortcuts and alternate tracks. Remove
   unnecessary excursions only when the complete quality comparison improves.
   Short common-endpoint runs allowed by the saved overlap policy are
   distinguished from unrelated overlaps and minimum-gap violations.
5. Retain the best fully verified candidate. Stop when the quality target is
   reached, the bounded candidate neighborhood is exhausted, or the common
   five-second deadline expires.

Hard geometry constraints take precedence over visual cost. Track conflicts and
crossings take precedence over shorter routes with fewer bends. This is a bounded
heuristic search: dense, cyclic, constrained, or nonplanar diagrams may still need
crossings. A later pass cannot replace a better verified result with a worse one.

The route search checks the same deadline inside its visibility-grid and endpoint
allocation loops. Typed refinement avoids a non-interruptible native routing
transaction. Browser and server workers also enforce the total request deadline
and receive complete candidate checkpoints, so terminating a slow worker can
still produce a usable preview. Explicit cancellation discards the job, including
its checkpoints; it does not apply them.

The preview displays pass count, elapsed time, and why the loop stopped. Expand
**Layout quality** to compare the first complete routing with the final routing.
These counts describe calculated candidates, not the diagram before layout.
Protected manual routes keep their exact geometry and are excluded from their
own repair penalties; automatic routes still account for their corridors. The
length summaries include these protected routes as fixed contributions, so the
whole-view and per-occurrence measurements cover all visible connections.

## Reuse

The view remembers the last applied algorithm ID/version, direction, relationship
order, default connection shape, minimum perpendicular gap, near-node overlap
policy, spacing, wrapping, target span, and connection-length priority.
Reopening All layout options selects that algorithm when it remains compatible. Scope,
pin protection, manual-route protection, and the connection-routing checkbox are
per-run choices and are not saved with the view.

The saved version records what was last applied; it does not embed or freeze the
algorithm's code. Applying again uses the currently installed implementation.
Changing to a generic arrangement clears the typed preference. Schematic
**Route only** retains the typed arrangement preference because it does not
reposition nodes.

Changing the view default does not replace explicit edge shape overrides. Use
**Reset all edge styles** to restore View default inheritance while keeping bends,
or **Clear bends & reset** to remove bends and return routes to automatic ownership
as well. Both whole-view actions include temporarily filtered-out edges and are
undoable. Moving nodes by itself preserves style overrides and route ownership.
See [layout actions](layout-actions.md#edge-shapes-inheritance-and-resets) for the
selected-edge variants and exact reset scope.

Useful sequences include:

- Fill a team view, apply delivery lanes, add manual annotations, and rerun with
  pins when the team backlog changes.
- Fill a PI view and choose the board to inspect explicit placements, shared work,
  unscheduled work, and cross-team dependencies together.
- Fill a process from an event, apply the process spine, then make an
  application-usage view and use realization layers for supporting systems.
- Compare a service view using realization layers with an application cooperation
  view using provider/consumer order.
- Refresh a saved query source, inspect the changed membership, and explicitly
  reapply the remembered layout when a new arrangement is useful.

## Common interface and file ownership

Algorithms live in their subsystem. The four explicit ArchiMate alternatives share
[reading-patterns.ts](../src/diagrams/packs/archimate/layouts/reading-patterns.ts):

- [`src/diagrams/packs/safe/layouts`](../src/diagrams/packs/safe/layouts)
- [`src/diagrams/packs/archimate/layouts`](../src/diagrams/packs/archimate/layouts)

The common contract is
[`TypedViewLayout`](../src/diagrams/typed-layout/contracts.ts). A descriptor
declares ID/version, subsystem, compatible local view types, label, description,
natural direction, documentation links, and `arrange(context)`.

`arrange` is pure. It returns one logical `{id, column, row, order?}` cell for each
visible occurrence plus any warnings. Matrix algorithms can return
`alignOrderSlots: true` to align the same `order` slots within each semantic row.
Slots are expanded before direction rotation. Shared packing, pins, protected routes,
orthogonal routing, schema validation, worker execution, and persistence remain
outside subsystem algorithms. Repeated occurrences of the same entity remain
distinct occurrences.

Register a new descriptor in
[`typed-layout/catalog.ts`](../src/diagrams/typed-layout/catalog.ts). The
Algorithm selector and description panel discover it automatically. Algorithms
must use resolved vocabulary origins and local IDs, not labels, colors, or
assumed namespace prefixes. Add a semantic fixture demonstrating the intended
ordering and a case for missing or ambiguous evidence.

## Programmatic planning

The existing `layout-plan` HTTP endpoint and `diagram_plan_layout` MCP tool accept
typed options:

```json
{
  "viewId": "process-review",
  "options": {
    "algorithm": "typed",
    "layoutId": "archimate.process-spine",
    "direction": "right",
    "relationDirection": "reverse",
    "connectionRouting": "perpendicular",
    "minimumEdgeDistance": 18,
    "edgeOverlap": "none",
    "spacing": 72,
    "respectPins": true,
    "preserveManualRoutes": true,
    "routeEdges": true
  }
}
```

Omitting `direction` uses the saved ArchiMate direction when present, otherwise the algorithm's natural direction. The optional
`relationDirection`, `connectionRouting`, `minimumEdgeDistance`, and `edgeOverlap`
fields inherit the saved view values, or forward (ArchiMate) / reverse (SAFe), smooth, 18, and none for an
unconfigured view. The example explicitly requests perpendicular inheritance;
individual shape overrides still take precedence. The planner returns a read-only
preview and a change set guarded by the original revision
and checksum. Apply it through the normal changes endpoint/tool. A stale change
set is rejected.

`diagram_get_operation_schema` with `sections: ["layout"]` retains the existing
Schematic option schema and additionally publishes `typedLayoutOptionsSchema`,
`layeredLayoutOptionsSchema`, and the descriptor catalog. The reusable diagram API exports catalog discovery,
context construction, and `planTypedViewLayout`.

Plans also return `stats.typedRefinement`, with `budgetMs`, `elapsedMs`,
`iterations`, `improvements`, `stopReason`, and complete `qualityBefore` /
`qualityAfter` measurements when routing was requested. Stop reasons are
`quality`, `converged`, `budget`, or `positions-only`. These diagnostics are
preview results, not persisted view preferences. Every typed layout gets the same
maximum five-second budget. The optional `layerWrapping`, `maxLayerSpan`, and
`edgeLengthPriority` controls are described in [compact layered layout](layered-layout.md).

For a compatible typed ArchiMate request, set `readabilityFirst: true` to compare
the original view against the proposed layout in `readability`. The mode starts
with perpendicular connections, 40 units between siblings and 72 units of spacing
unless saved or explicit values take precedence. Balanced has its own objective
and cannot be combined with this mode. For complete routed candidates up to 80
nodes and 100 connections, hard geometry, spacing, span, direction and captions
come first, then crossings, main-path crossings, bends, length and displacement.
Larger or incomplete comparisons use the standard planner score.

Position-only runs compare bounded placement alternatives too. Their
`placementBefore` and `placementAfter` contain `edgeLengths`, optional
`layerSpan`, and `edgeLengthBasis: "center-and-retained-route-estimate"`.
Both forms describe the first verified candidate versus the best retained
candidate. The UI separately measures the actual current view versus its preview
through reconstructed endpoint-to-endpoint polylines.

The common implementation lives in `typed-layout/engine.ts`,
`typed-layout/execution.ts`, `typed-layout/route-quality.ts`, and
`typed-layout/route-refinement.ts`. Each specialized algorithm remains a separate
file inside its subsystem.

## Prefill limit recovery

A query exceeding its node or relationship bound now produces an actionable
message instead of exposing jq's stdin prefix. When the recipe permits a higher
bound, the dialog offers **Raise node limit to 500 and preview again** or the
corresponding relationship action. The maximum comes from descriptor metadata.

Retry synchronizes the visible number field, parameters, and preview. It never
applies the fill automatically. At the declared maximum or an independent
traversal limit, the message asks you to narrow the query rather than offering an
ineffective increase.

The [recovery example](assets/typed-view-prefill-limit-recovery.png) uses a
deliberately low test limit to demonstrate the action without creating a large
model.

## Research and verification

See [typed-view-layouts-research.md](typed-view-layouts-research.md) for the source
register, version boundaries, concrete composition rules, and proposed expansion.

The implemented [model evolution and view-update workflow](model-evolution.md)
adds reviewed membership reconciliation, incremental placement, explicit
keep/exclude intent, snapshots, and model-change recipes. See its
[design and implementation record](model-evolution-and-view-reconciliation.md)
for the relationship between those workflows and explicit full arrangement.

Relevant repeatable checks:

```bash
bun run typecheck
bun test src/diagrams/__tests__/typed-layout.test.ts \
  src/diagrams/__tests__/typed-layout-algorithms.test.ts \
  src/diagrams/__tests__/typed-layout-iteration.test.ts \
  src/diagrams/__tests__/typed-route-refinement.test.ts \
  src/diagrams/__tests__/safe-typed-layout-refinement.test.ts \
  src/diagrams/__tests__/archimate-typed-layout-refinement.test.ts --timeout 60000
CHROMIUM_PATH=/path/to/chromium bun run smoke:typed-layout
CHROMIUM_PATH=/path/to/chromium bun run smoke:prefill
```

The tests cover real domain geometry changes and the actual worker/API path,
semantic and membership preservation, origin compatibility, cycles, explicit
schedule/ownership, protected geometry, all four directions, repeat application,
and stale write rejection. Browser verification additionally exercises actual
preview/apply/cancel and the production Content Security Policy.

Version-2 refinement verified on 29 November 2026:

| Check | Result |
| --- | --- |
| Combined diagram, MCP, native-source, view-query, and subsystem regression suite | 973 passed, 0 failed across 130 files |
| End-to-end typed routing | All 13 algorithms; all four directions for PI and allocation matrices; named ports and saved checkpoints independently revalidated |
| Full TypeScript check | Passed, including the diagram and main project checks |
| Full server, model, and editor build | Passed |
| Generated source-schema consistency | Passed; view schema includes the typed-layout preference |
| Biome checks for changed files covered by repository configuration | Passed |
| Real Chromium typed-layout smoke | Passed with routing enabled for process, deployment, composed SAFe PI board, quality details, and 390px dialog |
| Compiled managed editor smoke | Passed, including guarded writes, stale-token rejection, and restart |
| Browser errors / CSP violations | Zero in the typed-layout browser suite |

The real-budget dense regression uses 74 nodes and 208 valid Triggering links.
It completed in about 2.9 seconds on the verification host, including independent
validation of the returned geometry. This is an observed fixture result; larger
or more constrained views still use the same budget and checkpoint fallback.

The browser captures use seeded verification models and wait for a measured,
stable viewport before taking the saved-view screenshots.
