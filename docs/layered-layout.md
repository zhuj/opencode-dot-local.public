# Compact layers and connection lengths

**Layout → All layout options… → Advanced options → Layered** puts each semantic layer in a single strip. **Layered enhanced** keeps the same hierarchy but can pack wide layers into grids with aligned rows and columns. It groups each layer by node type and searches for shorter connections to the immediately preceding layer. Neither mode changes model relationships or creates routes.

The same controls are available to eligible specialized SAFe and ArchiMate layouts. Layouts with semantic matrix coordinates, such as a PI board's team/timebox intersections, preserve those coordinates.

## Use the controls

Open **All layout options…** from the **Layout** menu, choose **Layered enhanced** or a specialized layout under **Advanced options**, and inspect the preview before applying. Expand **Advanced connection layout** to set a span or change the length priority.

| Control | Behavior |
| --- | --- |
| **Wrap wide layers** | Allow a wide layer to occupy several rows or columns. Enabled by default. |
| **Target layer span** | A target for the dimension across the flow direction, in canvas units. Leave it empty for automatic sizing, or enter 160–10,000. |
| **Connection length priority** | **Longest connection first** minimizes the longest connection before the total length. **Total connection length first** reverses those priorities. |
| **Direction** | Rotates or reflects the complete arrangement while keeping labels and node bodies upright. |
| **Relationship direction** | Choose target → source (the default) or source → target along the selected direction. A saved explicit choice is reused. Selected presentation roots take precedence for rooted generic placement. |
| **Respect pinned nodes** | Keep pinned occurrences in place. Off by default. |
| **Preserve manual routes** | Keep authored routes and their endpoint positions. Off by default. Explicitly resetting routes to View default releases route protection but still follows the pinned-node option. |
| **Node to node distance** | Minimum distance between node and port envelopes; defaults to 24 units. Layer spacing may impose a larger gap. |
| **Node to edge / Edge to edge distance** | Save obstacle/parallel-track clearances for automatic perpendicular routing: 10 and 18 units by default. Position-only algorithms do not route connections. |

With a top-to-bottom or bottom-to-top flow, a wide layer can occupy several horizontal rows. With a left-to-right or right-to-left flow, a tall layer can occupy several vertical columns. Node bodies and displayed ports determine packing sizes; a long label or an exposed port receives its actual envelope.

The span is a target for an individual layer. It is not a promise that the entire diagram fits inside that width. Different ranks still occupy successive bands; fixed geometry, unusually large nodes, and disconnected components can make the complete diagram larger. A single object larger than the target is retained at its real size.

Automatic sizing uses a measured-area heuristic bounded to 640–2,400 canvas units. It does not depend on the current browser's pixel width or zoom. Independent connected components retain their separation, and isolated objects keep the existing measured grid placement.

The original selected scope remains meaningful. Unselected objects keep their geometry, and connections from moved objects to fixed objects still contribute to the whole-view length assessment. With a temporary filter, the default **Filtered diagram** scope keeps hidden occurrences fixed. Choosing **Entire view (including hidden nodes)** explicitly expands the scope.

The view's default edge shape starts as Smooth; individual edges start as View default and inherit it. Position-only layout preserves explicit shape overrides and does not introduce perpendicular routes. The default edge shape, perpendicular gap, and overlap policy are saved preferences, so they can be chosen here for subsequent routing. See [layout actions](layout-actions.md#edge-shapes-inheritance-and-resets) for inheritance and reset behavior.

The explicit **Reset edge routes** control (`resetRoutes: true`) clears bends, segment-relative label placement, manual protection, and raw shape overrides on relationships incident to the layout scope. Those edges return to View default, even if no node position needs to change. Relationships unrelated to the scope remain unchanged. Undo restores the exact previous styles, bends, and ownership. Without reset, explicit shapes remain unchanged. With Preserve manual routes off, position layout clears stale bends incident to moved endpoints and restores automatic ownership; ordinary dragging outside layout still preserves route ownership.

## Symmetric connections

Layered, Layered enhanced, and Radial hierarchy can place either end of an undirected association first. For example, `A → B ← C` can read as `A`, `B`, `C` along the layout axis if both associations are undirected. This affects placement only: stored sources, targets, ports, and arrowheads are unchanged. A directed association is not reversible.

Schematic **Arrange + route** can also use undirected associations to order objects within a presentation band, without changing authored hierarchy or routing endpoints. Explicit edge-role settings take precedence. Specialized ArchiMate layouts can place associated peers next to each other within a rank; ownership, dates, and other semantic ranks still follow the rules of the specialized layout.

## What the preview measures

Classic Layered neither optimizes connection lengths nor measures them for its preview. The measurements below are available for Layered enhanced and specialized layouts.

For a connection represented by points $p_0,\ldots,p_k$, its polyline length is

$$
L(e)=\sum_{i=1}^{k}\lVert p_i-p_{i-1}\rVert_2.
$$

The common metrics retain both whole-view and per-occurrence values:

| Scope | Maximum | Total |
| --- | --- | --- |
| Whole visible diagram | Longest visible edge occurrence | Sum of the visible edge lengths |
| One node occurrence | Longest edge incident to that occurrence | Sum of the lengths incident to that occurrence |

Each parallel edge occurrence contributes separately. A self-loop contributes once to its incident node's total. An isolated node has zero incident count, maximum, and total. Repeated occurrences of one semantic object have separate geometry and therefore separate per-occurrence measurements.

Protected connections remain part of the whole-view measurements. They are fixed constants for an operation that preserves their geometry. This keeps a short selected subgraph from concealing a long connection to an unselected object.

Polyline measurements describe the route's centerline through its recorded endpoints and waypoints. They do not include label dimensions, arrowhead outlines, or the small difference between a rounded corner and its underlying orthogonal polyline. Where placement uses endpoint-distance estimates before routing, those estimates are distinct from the final routed measurements.

## Explicit trade-offs

Shortening the single longest connection and shortening the total are sometimes competing goals. A hub can become closer to most neighbors while its most distant neighbor becomes farther away. The priority selector makes this choice explicit.

Layered enhanced commits one layer at a time. It chooses an ordered, fitting grid, then compares stable type order and predecessor-guided ordering within each type, at several cross-axis offsets. It scores center-to-center lengths to the immediately preceding layer, using the selected priority first and the other length measure second. A layer's downstream connections, same-layer links, skip-layer links, and links outside the selection do not enter its score. Whole-view preview lengths can therefore increase even when the placement improves on its own objective.

Specialized layouts use a different length comparison:

1. Compare the chosen whole-view objective: maximum for **Longest connection first**, total for **Total connection length first**.
2. Compare the other whole-view objective.
3. Compare the per-node incident profiles, sorted from the most burdened occurrence downward, using the same maximum/total priority.
4. Keep stable candidate ordering when these measurements tie.

There is no hidden weighted sum of maximum and total length. The complete per-node values remain available alongside the global summary. The search is a bounded heuristic over the candidates it evaluates, not a proof of the globally shortest possible diagram.

Length comparisons use a fixed precision of 0.001 canvas units. Each value is quantized once for comparison; the summary retains its unrounded measurement. This gives sorting a consistent order instead of treating different pairs as approximately equal with a changing tolerance.

Geometry protections precede length improvements. A candidate cannot win by introducing invalid coordinates, overlapping node/port envelopes, or changing protected occurrences. Specialized routing also verifies endpoint stubs, obstacles, self-intersections, unwanted shared tracks, and point crossings. A shorter route cannot compensate for invalid geometry.

For routed specialized layouts, the comparison orders geometry and unwanted track overlaps first, then target-span overflow, then point crossings, then the selected length objectives. Route reversals, detours, bends, and segment count break remaining ties.

### A concrete priority trade-off

The [specialized compaction regression](../src/diagrams/__tests__/typed-layout-layer-compaction.test.ts) includes an organization with eight children and ten additional parallel edge occurrences, using a 1,100-unit target. Its position-only search selects different valid placements:

| Priority | Maximum estimated length | Total estimated length | Span overflow |
| --- | ---: | ---: | ---: |
| Longest connection first | 503.441 | 7,050.962 | 0 |
| Total connection length first | 681.112 | 5,641.132 | 0 |

These are placement estimates in canvas units for that fixture. They show why a choice is useful: the shorter total comes with a longer worst connection. They are not a promise of the same improvement for every graph.

## Successive approximation

The enhanced and specialized planners each use a five-second request budget. Enhanced checks the resulting arrangement against rank order, canvas bounds and protected geometry before offering it. Specialized layouts can route and post-process candidates and retain the best verified result. Position-only layouts compare placement estimates without claiming to have verified new routes.

A clear first route does not by itself end the length search. The planner also considers relevant compaction and length alternatives. When the budget expires, a complete verified checkpoint can be used; an unfinished arrangement is never applied. Cancellation discards the pending job.

The preview and final application use the same options and planner. Changing a parameter or the observed model invalidates an older preview. Applying enhanced saves the preset and its wrapping, span, and length-priority preferences; applying classic clears the preset while keeping the enhanced preferences available for reuse.

## Specialized layouts

The following algorithms explicitly identify a rank or categorical-band axis suitable for same-layer wrapping:

- `safe.work-breakdown`
- `safe.outcome-evidence`
- `safe.governance`
- `archimate.organization`
- `archimate.deployment`
- `archimate.capability-map`
- `archimate.motivation`
- `archimate.motivation-up`
- `archimate.consumer-stack`
- `archimate.information-hierarchy`

Other specialized layouts preserve their semantic matrices or tracks. Their route refinement can still evaluate whole-view and per-node connection lengths. See [specialized layouts for typed views](typed-view-layouts.md) for the meaning of each arrangement.

## Design references

The implementation uses the following primary sources as design guidance:

- [ELK Layer Unzipping Strategy](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-layerUnzipping-strategy.html) describes splitting one layer into sublayers while preserving the ordering established during crossing minimization.
- [ELK Layer Unzipping](https://eclipse.dev/elk/blog/posts/2024/24-12-06-layer-unzipping.html) illustrates alternating sublayer placement and the effect of long edges.
- [ELK Minimize Edge Length Heuristic](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-layerUnzipping-minimizeEdgeLength.html) documents a total-edge-length heuristic for a two-way layer split. This editor additionally measures maximum length and each node's incident lengths.
- [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) separates layer assignment, crossing minimization, coordinate placement, and routing, including port constraints.
- [Graphviz dot](https://www.graphviz.org/docs/layouts/dot/) describes directional layered placement with crossing and edge-length reduction.

These references support the layout principles. The editor's target-span controls, objective priorities, native view semantics, and bounded verification policy are explicit implementation choices.

## Programmatic planning

The existing layout-plan HTTP endpoint accepts the same options as the UI:

```json
{
  "viewId": "dependency-review",
  "options": {
    "algorithm": "layered-enhanced",
    "direction": "down",
    "relationDirection": "reverse",
    "spacing": 72,
    "layerWrapping": true,
    "maxLayerSpan": 1000,
    "edgeLengthPriority": "longest-first",
    "respectPins": true,
    "preserveManualRoutes": true
  }
}
```

Use the same request with `modelId` in `diagram_plan_layout`. Omitting `relationDirection` inherits the saved view choice, or target → source for an unconfigured view. This changes ranking without changing relationship endpoints, ports, or arrows. Optional connection preferences inherit saved values; their defaults are Smooth, node/node-edge/edge distances of 24/10/18 units, and Use padding near shared endpoints. The example explicitly enables pin/manual protection; omitting either flag means false. Planning is read-only and returns a change set bound to the observed model revision and checksum. Apply through the normal guarded changes workflow. The request does not execute a layout mutation by itself.

Use `algorithm: "layered"` for classic strips; it does not accept enhanced-only controls. For a specialized layout, use `algorithm: "typed"` and the compatible `layoutId`. Operation-schema discovery returns the classic, enhanced, position-only, schematic, and typed schemas. Omitting the algorithm still selects Schematic.

## Historical browser captures

These captures predate the split into classic and enhanced modes. They compare the previous wrapped Layered implementation and specialized **Organization** (`archimate.organization`) on a 23-node, 22-edge fixture. Each baseline uses wrapping disabled; the comparison uses a **720 canvas unit** target span, downward flow, spacing 64, and **Longest connection first**. They are not current browser verification.

Routing is disabled for both specialized-layout runs to isolate placement. The lengths below measure the actual endpoint-to-endpoint connection geometry in the resulting views. Values are rounded to one decimal place where needed; the [recorded browser observations](assets/layered-layout-observations.json) retain the full measurements.

| Layout | Width, unwrapped → wrapped | Height, unwrapped → wrapped | Longest connection, unwrapped → wrapped | Total connection length, unwrapped → wrapped |
| --- | ---: | ---: | ---: | ---: |
| Previous wrapped Layered | 4,938 → 718 | 430 → 1,726 | 2,272.8 → 1,267.6 | 25,114.2 → 15,253.9 |
| Specialized Organization | 5,839.6 → 718.8 | 519.6 → 2,390.8 | 2,889.5 → 1,810.7 | 26,277.4 → 22,238.0 |

All values are in canvas units. Both results are narrower and taller, while the longest and total connection lengths decrease on this fixture. Semantic identities, view membership, node sizes, and pinned geometry are preserved. Some individual connections can become longer. These measurements establish neither a globally optimal arrangement nor obstacle-free connection routing; the position-only comparison leaves connection routing as a separate concern.

The screenshots use fit-to-view, so the before and after images have different zoom levels. Compare their canvas-unit measurements in the table rather than their pixel dimensions.

| Browser capture | What it shows |
| --- | --- |
| [Ordinary Layered before wrapping](assets/layered-layout-main-before.png) | The unwrapped baseline, with a wide rank. |
| [Ordinary Layered after wrapping](assets/layered-layout-main-after.png) | The same members arranged in successive compact rows. |
| [Preview and incident-length measurements](assets/layered-layout-main-preview-metrics.png) | Current-to-preview whole-view totals and the per-object incident-length table. |
| [Specialized Organization after wrapping](assets/layered-layout-typed-after.png) | The compact position-only specialized result. |
| [Controls at 390 pixels](assets/layered-layout-controls-mobile.png) | Advanced settings and the action footer on a narrow screen. |

The browser regression also verifies read-only preview and cancellation, invalidation after settings changes, exact Undo/Redo, and restored preferences after reload. It checks that the public planner is read-only and rejects a stale application with HTTP 409. The 390-pixel dialog has no horizontal overflow. The run records zero console, page, and Content Security Policy errors.

## Implementation

- [Layered planners](../src/diagrams/layout.ts)
- [Enhanced rank grids](../src/diagrams/layered-layout/rank-grid.ts)
- [Specialized compaction](../src/diagrams/layered-layout/compaction.ts)
- [Shared global and per-node metrics](../src/diagrams/layered-layout/metrics.ts)
- [Typed layout loop](../src/diagrams/typed-layout/engine.ts)
- [Route quality and verification](../src/diagrams/typed-layout/route-quality.ts)
- [Public layout request schemas](../src/diagrams/layout-planning.ts)

The diagram package exports the common packing, length-summary, and budget helpers through its public entry point. The focused regressions include measured envelopes, all four directions, cycles, selected roots, fixed endpoints, parallel edges, loops, whole-view boundary connections, saved preferences, and worker checkpoints.

Run the real-browser regression with a Chromium executable:

```sh
CHROMIUM_PATH=/path/to/chromium bun run smoke:layered-layout
```

The smoke fixture exercises both Layered choices, wrapping and metrics, cancellation, Undo/Redo, restored settings, and a narrow-screen dialog.
