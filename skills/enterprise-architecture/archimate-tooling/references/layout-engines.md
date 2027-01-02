# Layout engines and drawing workflow

Research checked **2026-12-05**. This is tool guidance and original authoring
heuristics, not ArchiMate language rules. Scope: Archi User Guide **5.12.0**;
ELK, yFiles for HTML and Graphviz official documentation snapshots on that date.
Those websites are not release-pinned APIs: verify options against the installed
build before generating executable configuration. Sources T23–T40 are indexed in
[sources.md](sources.md#layout-research-2026-12-05).

For the placement contract and rendered acceptance (including when a caller links
this reference directly):
Load skill `dot-local:archimate-diagram-layout`, then read `references/geometry-workflow.md` from its returned base.
If unavailable, stop generated layout, routing repairs, and visual acceptance;
continue independent inspection or exchange that preserves existing geometry.

## Contents

- [Separate meaning from geometry](#separate-meaning-from-geometry)
- [Prepare a layout contract](#prepare-a-layout-contract)
- [Lay out, route, render, inspect](#lay-out-route-render-inspect)
- [Archi](#archi)
- [ELK Layered](#elk-layered)
- [yFiles for HTML](#yfiles-for-html)
- [Graphviz dot](#graphviz-dot)
- [Handle difficult views](#handle-difficult-views)
- [Record acceptance](#record-acceptance)

## Separate meaning from geometry

Maintain three representations and an explicit mapping between them:

| Representation | Keep here | Preserve across re-layout |
|---|---|---|
| Semantic model | Element/relationship IDs, types, source/target, access mode, properties | All architecture assertions |
| View | Occurrence IDs referencing concepts, included relationships, labels, grouping, visibility | Chosen scope and concept identity |
| Layout working graph | Ranks, ports, dimensions, ordering hints, dummy vertices, route segments | Mapping back to view occurrences |

**Authoring rule:** never reverse a relationship, substitute Association, create
a new concept, or invent a junction to satisfy a layout algorithm. ELK's cycle
breaking is an internal layout phase; subsequent phases assign layers, reduce
crossings, place nodes and route edges. Restore/render original semantic
source/target and arrow notation when mapping the result back. Temporary layout
constraints and dummy edges must not become model relationships. [T24](https://eclipse.dev/elk/blog/posts/2025/25-08-21-layered.html)

Read/access arrows, undirected associations and provider-to-consumer relations
are not a universal sequence. Define the narrative ordering independently of
their direction. If the composition is undecided and the design companion is available:
Load skill `dot-local:archimate-design`, then read `references/layout-patterns.md` from its returned base.
Otherwise use the supplied axes and view selection; do not guess a materially ambiguous scope.

## Prepare a layout contract

Record these fields before choosing an engine; the table is a proposed working
format, not an exchange schema.

| Field | Example / decision |
|---|---|
| Question and audience | Which applications and information support order fulfillment? |
| Language/tool profile | Declared ArchiMate edition; installed tool, renderer and layout build |
| Horizontal axis | Process stages, provider-to-consumer trace, or explicitly named columns |
| Vertical axis | Architecture layers, responsibilities, or domains; state which |
| Ordering | Main path; parallel peers; stable order of shared objects |
| Grouping | True model containment, view-only grouping, or no nesting |
| Routes | Preferred attachment sides; channel for long/returning edges |
| Labels | Custom relationship text; node wrapping; font and intended display size |
| Identity | Repeated occurrences reference one concept; make repetitions recognizable |
| Stability | Preserve existing positions, relative order, or allow full re-layout |

For a process-across-columns view, a useful **heuristic** is stages across x and
support responsibilities down y. For a traceability view, columns may instead
mean process / information / application. Explain the axes in the title or
legend; do not let similar geometry imply chronology in the second case.

An engine's left-to-right direction means its successive ranks advance along x.
It does not establish independent horizontal architecture bands. ELK partitions
also order along the main direction. A two-axis contract needs compatible lane
constraints, staged placement, or explicit positions followed by routing; merely
setting `direction=RIGHT` is insufficient. [T23](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html),
[T26](https://eclipse.dev/elk/reference/options/org-eclipse-elk-partitioning-activate.html)

## Lay out, route, render, inspect

Apply this **synthesized workflow**:

1. Snapshot semantic records and the existing view. Select the minimum concepts
   and relationships needed for the question; identify intentionally omitted detail.
2. Finalize visible names and custom edge labels. Measure with the renderer's
   actual font where possible; include wrapping, type icons, padding, container
   headings and exposed labels in bounds.
3. Assign the important rows/columns and primary path. Order adjacent peers and
   connection anchors together to reduce crossings near endpoints.
4. Run layout with measured dimensions. Separate algorithm constraints from the
   architecture graph; give the engine freedom only where the contract allows it.
5. Route relationships without changing their semantics. Reserve perimeter
   channels for returns and separate routes that would become ambiguous if shared.
6. Map node positions, connection sections and labels back using occurrence IDs.
   Respect the format's parent-relative coordinate system; do not assume every
   coordinate is absolute. Do not discard sections of a compound edge.
7. Render at the intended presentation/export size. Inspect text clipping,
   node/label/edge intersections, arrowhead visibility, ambiguous crossings and
   boundary crossings. Reflow locally when possible.
8. Compare semantic records and view membership with the snapshot. Report any
   deliberate scope change separately from geometric edits.

Supply node dimensions, measured label bounds, and port geometry when port
constraints require it. ELK algorithms generally do not estimate text size.
Its extended edges can contain multiple sections. Supplying
only names and expecting the engine to produce collision-free labels is unsafe.
[T25](https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/jsonformat.html)

## Archi

In **Archi 5.12.0**, the Manual router permits bendpoints; Manhattan routing is
orthogonal and does not permit manual bendpoints. Orthogonal connection anchors
are a separate preference. Choose the routing mode before promising waypoint
control. Nesting and Automatic Relationship Management can offer relationship
creation as objects are placed inside others: check the settings and model
changes before treating movement as geometry-only. The Visualiser's Layout
button concerns that window, not evidence of a general view-layout command.
[T2](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf),
printed pp. 44–49, 94 and 163–164, reread 2026-12-05.

**Workflow:** align related objects, distribute spacing, use the grid consistently,
then adjust routes and labels. Preserve the actual containment relationship and
concept IDs. Recheck nested relations after moves and validate the model using
the installed tool. A neat screenshot does not establish valid nesting semantics.

## ELK Layered

Use ELK Layered for a directed view when layered placement, orthogonal routes,
ports or compound graphs fit the contract. It supports these features, but each
needs the correct options and input data. Generic ELK features do not constitute
an ArchiMate renderer or validator. [T23](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)

The following are documented identifiers, not a ready-to-run configuration:

| Option | Scope and behavior | Decision / limitation |
|---|---|---|
| `org.eclipse.elk.algorithm=org.eclipse.elk.layered` | Select the algorithm | Check the wrapper's accepted option form [T23] |
| `org.eclipse.elk.direction=RIGHT` | Set the principal layout direction | Does not create architecture-layer bands [T23, T24] |
| `org.eclipse.elk.edgeRouting=ORTHOGONAL` | Request orthogonal routing | Supply ports/label bounds; inspect resulting routes [T23] |
| `org.eclipse.elk.portConstraints` | Node-level `FREE`, `FIXED_SIDE`, `FIXED_ORDER`, `FIXED_RATIO`, `FIXED_POS` | Prefer the least restrictive useful constraint [T27] |
| `org.eclipse.elk.partitioning.activate` | Enable ordered partitions on a parent | Reliability may require all nodes partitioned or absence of partition-crossing cycles [T26] |
| `org.eclipse.elk.layered.layering.layerConstraint` | Node-level `NONE`, `FIRST`, `FIRST_SEPARATE`, `LAST`, `LAST_SEPARATE` | Not an arbitrary numeric rank assignment [T28] |
| `org.eclipse.elk.hierarchyHandling` | `INCLUDE_CHILDREN` processes a subtree together until `SEPARATE_CHILDREN` | Configure compound handling explicitly [T29] |
| `org.eclipse.elk.layered.feedbackEdges=true` | Parent-level routing of feedback edges around nodes | Keep their original semantic direction [T30] |
| `org.eclipse.elk.layered.considerModelOrder.strategy` | Prefer model order when it does not add crossings | A preference, not a coordinate lock [T31] |
| `org.eclipse.elk.layered.crossingMinimization.forceNodeModelOrder=true` | Prevent crossing minimization from changing established node order | Requires order established beforehand, e.g. `NODES_AND_EDGES` [T32] |
| `org.eclipse.elk.separateConnectedComponents` | Process disconnected components separately | Check final packing against the view's semantic bands [T33] |
| `org.eclipse.elk.layered.mergeEdges` | Share unported incoming/outgoing attachment points | Geometric merging; never an ArchiMate junction [T34] |

Primary references for the table: [T26](https://eclipse.dev/elk/reference/options/org-eclipse-elk-partitioning-activate.html),
[T27](https://eclipse.dev/elk/reference/options/org-eclipse-elk-portConstraints.html),
[T28](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-layering-layerConstraint.html),
[T29](https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html),
[T30](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-feedbackEdges.html),
[T31](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-considerModelOrder-strategy.html),
[T32](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-crossingMinimization-forceNodeModelOrder.html),
[T33](https://eclipse.dev/elk/reference/options/org-eclipse-elk-separateConnectedComponents.html),
[T34](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-mergeEdges.html).

Do not enable every constraint at once. Diagnose whether a defect concerns rank,
within-rank order, dimensions, ports, routing or labels; change the corresponding
stage. Retain reproducible input order and the actual engine/configuration in the
acceptance record. Model-order preference alone does not promise stable geometry.

## yFiles for HTML

The retrieved hierarchical-layout guide documents integrated label placement,
layer/sequence constraints, grouping, ports and user-defined layering. Its
`edgeDirectedness` layout data can influence placement separately from the
ordinary forward-edge convention. Verify the API for the installed version;
do not copy examples between older Java APIs and current HTML APIs.
[T35](https://docs.yfiles.com/yfiles-html/dguide/hierarchical_layout/)

For an existing diagram, from-sketch/incremental layout uses existing coordinates;
scoped edge routing can restrict which routes change. It preserves the reader's
mental map better than recomputing everything, but relative-position preservation
and exact-coordinate locking are different requirements. Supply valid starting
coordinates and inspect what moved. [T36](https://docs.yworks.com/yfiles-html/dguide/layout-incremental_layout/)

## Graphviz dot

`rankdir=LR` selects left-to-right ranks; `rank=same` puts a subgraph's nodes in
the same rank; `constraint=false` excludes an edge from ranking. Keep these
layout hints separate from semantic endpoints. Under `LR`, a same-rank set is a
column, not a horizontal architecture band. [T37](https://www.graphviz.org/docs/attrs/rankdir/),
[T38](https://graphviz.org/docs/attrs/rank/), [T39](https://graphviz.org/docs/attrs/constraint/)

The official `splines=ortho` documentation explicitly says the routing does not
handle ports or, in `dot`, edge labels. Do not promise reliable labeled orthogonal
output from that flag. Choose supported routing/labeling, post-process carefully,
or use another engine, then render and inspect. Graphviz output alone does not
prove correct ArchiMate notation. [T40](https://graphviz.org/docs/attrs/splines/)

## Handle difficult views

The following are **original review heuristics**, not tool guarantees or standard
requirements:

| Situation | Preferred response |
|---|---|
| Shared data/application hub | Place near its consumers, reserve clear ports; use multiple marked occurrences of the same concept only when this improves reading |
| Dense many-to-many support/access | Use a focused view or matrix; do not hide relationships merely to improve a crossing count |
| Return or long edge | Route in an outer channel; keep endpoints and arrowheads readable |
| Parallel relationship types | Give routes and labels distinct space; never collapse types into one unlabeled line |
| Crossing looks like a branch | Separate routes or use an unambiguous crossing convention; add a semantic junction only when warranted by the model |
| Nested objects spill or obscure headers | Resize containers from inner content outward; inspect boundary routes and coordinate transforms |
| Disconnected components | Pack by meaningful scope/ordering; do not invent relationships to force alignment |
| New node destabilizes an established view | Reuse positions/order and perform local placement/routing before trying full re-layout |
| Labels unreadable at export scale | Split the view or shorten labels without losing meaning; do not shrink text indefinitely |
| Incompatible axes or depth levels | Use linked overview/detail views sharing IDs rather than force one optimizer to satisfy contradictory constraints |

## Record acceptance

Return the declared axes and pattern, exact renderer/layout build, configuration,
semantic/view diff result, render inspection result, and any unresolved overlaps
or notation limitations. Report import and language validation separately from
geometry checks. If only textual constraints were prepared, state that layout
and rendering were not executed; never report a visually verified artifact from
coordinates or a successful command alone.
