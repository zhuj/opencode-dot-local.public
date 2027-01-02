# Hierarchical live layout

**Layout → Live hierarchy… → Start hierarchical live layout** starts an interactive directed arrangement. It uses the direction and relationship order selected in the dialog. The live panel also offers **Layout mode → Free** for undirected movement and **Hierarchical** for directed movement. A temporary diagram filter does not limit a live session: the start dialog states that it affects the entire saved view, including temporarily hidden nodes.

## Controls

| Control | Behavior |
| --- | --- |
| Layout mode | Switch between Free and Hierarchical without replacing the session or losing temporary pins. |
| Direction | Left → right, Right → left, Top → bottom, or Bottom → top. It selects the physical progression axis. |
| Relationship direction | Target → source by default, or Source → target. It selects which recorded endpoint comes first along that axis; endpoint identities, named ports, and arrows are preserved. |
| Link distance | Preferred separation between connected nodes and hierarchy levels. Bodies and displayed ports receive enough additional clearance. |
| Spacing and protection | Node to node (24), node to edge (10), and edge to edge (18) minimum distances, initialized from the view. Node clearance affects movement; edge clearances apply to automatic perpendicular routes after settling. |
| Respect pinned nodes | Keep saved view pins fixed. Off by default. Session pins and dragged nodes remain fixed independently. |
| Preserve manual routes | Keep authored bends and both endpoints fixed. Off by default. |
| Force tuning | Existing center, repel, and link controls remain available in an expandable section. |
| Keep settling | Keep gently reheating while meaningful progress continues. A stable simulation idles. |
| Pause / Resume | Freeze or continue movement. Changing direction while paused takes effect when resumed. |
| Pin selected / Unpin selected | Hold or release occurrences for this live session. Dragging a node also pins it. |
| Stop and keep layout | Confirm the final positions, check and improve automatic connections, confirm the resulting routes, then close. |

Direction defaults to the view's saved direction, or Left → right. Relationship direction uses the saved preference, or Target → source. Switching modes retains both choices, force values, Keep settling, and pause state. The direction controls are hidden and disabled in Free mode. Changes made in the live panel are session preferences; opening the view later does not restart the simulation.

## How directed movement works

The live worker builds a deterministic hierarchy from the current view's occurrence identities and existing directed relationships. It follows target-to-source arcs for the default relationship order and source-to-target arcs for the forward choice. These arcs belong only to the calculation; the model is unchanged. Strongly connected components are condensed before assigning successive ranks. Nodes in a cycle share a rank; the layout does not reverse their model relationships. Disconnected components are packed separately.

Alternating layer sweeps and bounded adjacent-order comparisons reduce crossings. Long relationships can reserve intermediate virtual tracks, subject to a bounded allocation. Node bodies and named-port envelopes determine actual clearance. Live forces then move nodes toward the resulting positions, with separation forces maintaining rank progression and within-layer order.

The simulation uses the same pause, reheat, update, pinning, collision, and settling lifecycle as Free mode. Changing direction recomputes targets; it does not teleport the graph. During a direction reversal, collision resolution allows nodes to pass toward their new ordering instead of trapping them on the old side of one another. Pins take precedence when a requested direction cannot satisfy all constraints.

## Connections and crossing quality

Position ordering and connection routing are separate stages. While nodes move, the live canvas continues drawing their connections. Once movement settles, or when Stop is chosen, the editor first confirms the latest positions in storage. A disposable worker then checks the complete displayed routes and improves automatic geometry where necessary.

The routing stage reuses the existing schematic obstacle router and bounded route refinement for effective automatic perpendicular connections. A connection's effective shape comes from its individual override or, when set to View default, the view's saved shape. New views use Smooth. Smooth and Direct connections retain those shapes during movement and settling; live layout does not silently switch them to perpendicular.

For eligible perpendicular routes, deterministic route orders use a strong crossing penalty. Improvements prioritize valid geometry, node clearance, the saved minimum parallel-run gap, conflicting track overlap, and crossings. Shorter paths alone do not replace an already clear arrangement. A clean diagram therefore produces no route changes.

Every attempt and quality measurement shares a three-second budget. Routing runs once for the current settled arrangement, not on each animation frame. An interrupted search retains the last verified result and reports that some connections still need review.

The routing operation does not move nodes, change saved view preferences or raw edge shape overrides, create objects, reverse relationships, or move explicit named ports. With Preserve manual routes enabled, authored bends and their endpoints are protected. With it off, the settled layout may replace manual paths with automatic geometry. Ordinary node movement outside layout retains manual/automatic ownership.

Minimum distances default to 24 units between nodes (range 4–240), 10 between nodes and unrelated automatic perpendicular routes (range 4–120), and 18 between parallel edges (range 4–120). The view overlap policy defaults to **Use padding**. **Allow same type overlap** permits a short common-endpoint run only for matching types; **Allow overlap** permits that short run for any types. The requested gap still applies away from the common endpoint. Saved choices are available in **View → Connections** and finite layout. Live spacing controls apply to the current session without rewriting view defaults.

The panel reports the quality of the reconstructed saved paths, including retained manual paths. It checks pair crossings, conflicting overlaps, minimum-gap violations, self-intersections, invalid geometry, and node-boundary violations. A stable simulation does not by itself mean that the connections are clear. Cycles, nonplanar relationships, fixed ports, pins, and retained manual routes can leave crossings or make the requested gap infeasible. The panel reports unresolved geometry and retains protected paths rather than claiming a universal zero-crossing result. Dynamic and filtered views preserve the editor's count-free feedback convention.

## Save and cancellation behavior

The final position frame is captured and saved before routing starts. The route result must still match the observed model and view when it is submitted. The editor waits for authoritative confirmation of the routes and checks all routing inputs: node positions and sizes, occurrence identities, edge geometry, port bindings, profile data, and display settings. An optimistic preview alone cannot confirm a successful save.

Changing direction, relationship order or mode, reheating, resuming, dragging, pinning, changing topology, or leaving the view invalidates or cancels obsolete routing. A later route, geometry, profile, display, or connection preference change also invalidates a previous quality report. A paused session retains its draft when saving fails and supports an explicit retry. Navigation can discard obsolete workers without waiting for their results.

## Implementation and verification

| Area | Files |
| --- | --- |
| Hierarchy ordering and targets | `src/diagrams/force-hierarchy.ts` |
| Live forces and direction changes | `src/diagrams/force-layout.ts` |
| Bounded obstacle routing and full quality report | `src/diagrams/live-hierarchy-routing.ts` |
| Controls and save lifecycle | `src/diagrams/client/dynamic-layout-ui.ts` |
| Saved-input validation | `src/diagrams/client/live-routing-state.ts`, `live-layout-confirmation.ts` |
| Independent browser regression | `scripts/smoke-hierarchical-live-layout.ts` |

Run the browser regression with an installed Chromium executable:

```sh
CHROMIUM_PATH=/path/to/chromium bun run smoke:hierarchical-live-layout
```

Focused tests cover all four starting directions, both relationship orders and sequential direction reversals, a feasible crossed-layer fixture, cycles, self-loops, long links, disconnected components, port footprints, pins, deterministic settling, worker pause/reconfiguration, and preservation of Free mode. Routing regressions cover obstacles, removable crossings, named ports, inherited shapes, unchanged explicit and manual geometry, minimum gaps, failed paths, self-crossings, cancellation, and the shared deadline. Save regressions check delayed confirmation, explicit retries, stale geometry, and view retirement.

## Design references

The [ELK Layered documentation](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) describes successive layers, crossing minimization, node placement, and edge routing as distinct concerns. Its [phase overview](https://eclipse.dev/elk/blog/posts/2025/25-08-21-layered.html) explains cycle handling and alternating layer sweeps.

The [WebCoLa directed-flow example](https://marvl.infotech.monash.edu/webcola/examples/unix.html) demonstrates separation constraints for directed flow and obstacle routing after movement finishes. This implementation follows the same separation of responsibilities using the repository's existing simulation and router; it adds no application dependency.
