# Useful exploration of graphs with 10,000+ objects

Research snapshot: 2026-11-11. This document records recommendations, the
implemented first step, and the evidence behind later proposals. The first step
is bounded semantic tracing over a fresh source observation. It does not render
10,000 objects simultaneously, add a persistent collection index, or establish
browser performance for a proposed renderer. See [the editor guide](visual-editor.md)
for controls and limits.

## Recommendation

Build around **search, a selected object, and a specific question**. Retrieve a
bounded subgraph that answers that question, retain the surrounding context, and
let the user expand it deliberately. Add a separate aggregate overview when
users need to understand the whole collection.

The implemented traceability feature retains the existing SVG cards and local
layout worker. A shared semantic query service answers “What is this for?” and
“How is it tested?” for both the LLM and the GUI without a renderer migration.
It exposes incomplete observations and traversal limits. Treat support for a
10,000-object collection and drawing 10,000 objects as separate capabilities.

For a later whole-collection view, prototype **Sigma.js 4 with Graphology** first.
Compare it with Cytoscape's WebGL renderer using the actual project data and
styles. Also evaluate MSAGLJS when stable, map-like semantic zoom is more useful
than a moving network. These are proposed experiments, not dependency changes.

This recommendation follows the search/context/expansion approach described by
van Ham and Perer, whose research starts with a user's partial information need
and limits the visible context around relevant objects. Neo4j Bloom provides a
current product example: search or a graph snippet starts a scene, with bounded
neighbor expansion and domain-specific perspectives. These references support
the interaction pattern; they do not require introducing Neo4j into this project.
([Research paper](https://research.ibm.com/publications/search-show-context-expand-on-demand-supporting-large-graph-exploration-with-degree-of-interest),
[Bloom interactions](https://neo4j.com/docs/bloom-user-guide/current/bloom-visual-tour/bloom-scene-interactions/),
[Bloom perspectives](https://neo4j.com/docs/bloom-user-guide/current/bloom-perspectives/bloom-perspectives/))

## Constraints at the November 2026 baseline

The legacy editor used Cytoscape 3.35.0 for headless layouts in a worker and SVG
cards for rendering. Its browser requested at most 120 nodes. The HTTP graph
limit was 250 nodes, five hops, and 4,000 observed edges. Library and ordinary
relationship-graph inventories stopped at 2,000 records or 8 MB per source.
The legacy layout worker and source adapters are in the history before the GLSP
integration (`8417553^`). See the [current editor guide](visual-editor.md) and
[editor measurements](performance/README.md) for the GLSP workspace.

Semantic tracing bypasses that inventory path. `sourceGraph` observes structured
source headers in one pass under configured scan budgets, which apply per
registered directory. The query creates a transient adjacency index and performs
bounded semantic breadth-first walks. MCP defaults to depth eight, 120 nodes,
400 returned edges, and 20,000 incident-edge inspections. The GUI requests the
same node/edge bounds, separates objects observed from objects displayed, and
offers Open by ID for a known record outside bounded Library results.
([Source projection](../src/lib/source-graph.ts),
[generic traversal](../src/lib/graph-tools/trace.ts),
[application policy](../src/subsystems/structree/traceability.ts))

| Capability | State in this change |
| --- | --- |
| Fresh structured source graph and indexed bounded semantic traversal | Implemented; rebuilt for each independent trace, with no persistent trace cache |
| Shared MCP and GUI purpose/test paths, provenance, evidence references, and boundaries | Implemented; execution freshness and passing tests are not assessed |
| Known-ID navigation outside the current Library page/inventory | Implemented; normal source validation and scan budgets still apply |
| Exhaustive discovery/search over a persistent large-collection index | Proposed; ordinary Library limits remain |
| Aggregate overview, semantic zoom, renderer substitution, and layout experiments | Proposed; no production renderer migration |
| Browser FPS or pan/zoom performance at 10,000 visible nodes | Not measured or claimed |

Increasing the SVG limit or replacing SVG with WebGL would leave the inventory
limit in place. Conversely, making all records searchable need not put them all
in the browser. There are three independently bounded layers:

| Layer | Data and responsibility | Appropriate presentation |
| --- | --- | --- |
| Collection | All indexed object identities, types, compact metadata, and relations, with source coverage | Counts, facets, search, aggregates |
| Working subgraph | Objects and relation paths needed for the current question | A small editable graph and accessible result list |
| Visible detail | Labels, rich cards, Markdown, evidence, and controls for the current focus | Inspector and zoom-dependent detail |

Counts need a scope: “visible,” “matched in the indexed collection,” or “known
total.” A truncated source must not produce a global claim that an object has no
tests. Source failure, missing target, traversal limit, and genuinely absent
relationships need different diagnostics.

## Interaction design

The following are product recommendations, including work beyond the immediate
traceability implementation.

| User task | Recommended interaction | Bound and feedback |
| --- | --- | --- |
| Find an object | Search by identifier/title, then source/type/category; open directly from results | Search remains useful without drawing the collection |
| Explain its purpose | **What is this for?** follows declared upstream roles and lists rationale/requirement/feature paths | Show relation names and the source of each assertion |
| Inspect verification | **How is it tested?** follows scenario/test/evidence roles | Separate test linkage, execution outcome, and acceptance |
| Understand impact | Select a typed relation family and expand one step | Show the number hidden and offer a further expansion |
| Inspect a high-degree hub | Group neighbors by type/relation/project, search within the group, or paginate | Never silently choose the first neighbors as an exhaustive answer |
| Understand the collection | Show aggregates by project/module/type or a clearly identified community partition | Display group size and incomplete-source status |
| Compare alternatives | Pin a few objects and show bounded paths between them | Report which paths were searched and any bound reached |
| Return to context | Back/forward through focus and scope, preserve manual pan/zoom and retained positions | Layout and Fit remain deliberate, independent actions |

Keep the accessible outline or result table as a first-class view. Users should
be able to follow a path, open evidence, and edit a relationship without precise
mouse targeting. A graph alone is a poor representation of long names, detailed
evidence, or large result sets.

### Overview, focus, and semantic zoom

At collection scale, use simple marks or aggregate nodes; show only high-priority
labels. As users zoom or expand a group, reveal object labels, then selected
cards. Load Markdown only in the inspector. Preserve the selected object and its
path when the surrounding overview changes.

Group by authored structure before inferring communities: project/module/type
groups have meanings users can verify. If a community algorithm is offered,
label its grouping as computed, retain the configuration, and do not write its
result back as an authored relationship. An aggregate node is a presentation
object, not a saved domain object.

Suppress unrelated edge families by default. Overview edge bundling may make
flow between groups legible, but inspection must expose the individual source
and target records. A bundle, geometric proximity, or community membership is
not a traceability assertion.

A recent primary research example is Nachmanson and Chen's 2026 MSAGLJS preprint:
it uses a tile pyramid with readable high-priority labels and routed edges. The
paper reports a benchmark suite reaching **32,768 nodes and 236,978 edges** and
separately measures parsing, layout, routing, and tile construction. That is
evidence of a relevant approach, not an editor FPS measurement or a promise for
arbitrary project data.
([Paper](https://arxiv.org/abs/2605.17498),
[MIT-licensed implementation](https://github.com/microsoft/msagljs))

## Traceability is a semantic query

“Up” and “down” describe intent, not necessarily the physical direction of a
stored reference. A scenario might point to its feature while a feature points
to one or more scenarios. The application must declare how each field
participates in the trace, including reverse traversal. Generic graph code
should receive those descriptors rather than recognize built-in object names.

Use the same semantic service in MCP and the GUI; the GUI projects its result
into browser-safe presentation contracts. The implemented answer includes:

- The requested object, question mode, effective bounds, and observed edge roles.
- Observed object identities and typed edges, retaining the authored field and
  owning object for provenance.
- Bounded paths explaining why a result is connected to the selected object.
- Separate purpose and test result groups, with scenarios/implementation objects
  retained in paths and authored test-file/citation references attached to origins.
- Unresolved/ambiguous identities, source completeness, and the reason a bounded
  walk stopped. Excluded relation families are documented policy; they are not
  individually enumerated as skipped edges in the response.

The current query preserves different authored fields, rejects ambiguity as a
traversable identity, and uses visited sets so cycles terminate. It returns one
shortest discovered path per result rather than every possible path. Collapsing
strongly connected groups with an inspectable internal view remains a future
overview improvement.

The implemented answer retains intervening scenarios and implementation objects
in explanation paths; reversing the same semantics from a test reveals its
declared purposes. For an ADR, it follows authored purpose and implementation
paths without inventing feature links from shared words. A future improvement
is an explicit per-scenario branch review that identifies uncovered branches
against a declared scope. That coverage analysis is not implemented by the
current reachable-test result.

Distinguish these states explicitly:

| Observation | Safe interpretation |
| --- | --- |
| Test object is linked | A verification intention is recorded |
| A result/evidence record is linked | Evidence is available for inspection |
| Recorded result is passed | That recorded run passed within its stated scope |
| Work item is done | Workflow completion was recorded |
| No test was found in a bounded or partial search | Coverage is unknown outside the searched scope |

The LLM can explain the returned evidence, but it should not convert incomplete
reachability into “fully tested.” A future coverage metric needs a declared
denominator, accepted relation roles, exclusions, and freshness rules.

## Layout choices

| Layout | Good use | Tradeoff |
| --- | --- | --- |
| Layered/hierarchical | Purpose → feature → scenario → test → evidence; dependency paths | Many-to-many edges and cycles need explicit handling; large global graphs create crossings |
| Concentric/radial | A selected object and a few rings of context | Wide hubs consume space; rings do not explain relation semantics |
| Circular | A small peer set or a stable local comparison | Thousands of labels around a circle are not readable |
| Force-directed | Cluster structure and exploratory aggregate overviews | Position implies no semantic direction; repeated motion disrupts reading |
| Grid/table | Comparing attributes and reviewing search/coverage results | Topology is less visible, so provide path drill-down |

The implemented trace graph uses hierarchical direction with semantic labels,
preserved authored-field provenance, and natural upstream roots, so ancestors
can appear above the selected object. It does not pin the selected object. Keep force layout as an exploratory
option. Preserving positions on future incremental expansion, without global
fitting after each selection, remains an interaction recommendation.

Graphology's ForceAtlas2 implementation offers a worker and Barnes–Hut
repulsion, documented as reducing the repulsion calculation from quadratic to
approximately `O(n log n)`. That does not bound every part of layout or rendering.
If adopted, initialize coordinates deterministically, enable the appropriate
optimization explicitly, limit computation, and stop/terminate obsolete workers.
([Graphology layout documentation](https://graphology.github.io/standard-library/layout-forceatlas2.html))

ELK is a layout engine rather than a graph renderer. Its layered algorithm
supports direction, ports, compound graphs, and several routing styles; elkjs
can run through a Web Worker. It is a good candidate when bounded trace diagrams
need stronger routing or compound-node support than the existing layouts.
Its repository is licensed under EPL-2.0, so package selection and notices need
to account for that license.
([Layered algorithm](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html),
[elkjs worker integration](https://github.com/kieler/elkjs),
[license](https://github.com/kieler/elkjs/blob/master/LICENSE.md))

## Renderer and library comparison

This table is a shortlist, not a measured performance ranking. Exact dependency
versions and distributable licenses must be checked before adding a package.

| Candidate | Relevant capability and license evidence | Fit for this editor |
| --- | --- | --- |
| **Existing SVG + Cytoscape worker** | Rich DOM cards; Cytoscape 3.35.0 installed with MIT metadata | Keep for bounded editing and the first traceability UI; collection indexing remains separate |
| **Sigma.js 4 + Graphology** | WebGL renderer with GPU SDF labels; MIT repositories | First optional large-overview prototype; requires an adapter, typed query layer, inspector, and accessibility view |
| **Cytoscape canvas/WebGL** | Existing graph ecosystem; WebGL path documented by maintainers | Compare as a reuse-oriented renderer alternative; benchmark exact installed version, supported styles, labels, and integrated GPUs |
| **AntV G6** | Graph/tree framework with built-in node/combo collapse/expand; MIT repository | Attractive if nested grouping and extensive editing behaviors justify replacing more of the current interaction layer |
| **MSAGLJS** | Layout/routing plus SVG/WebGL modules; MIT repository; recent map-style semantic zoom research | Prototype when stable whole-collection navigation and readable routes are central requirements |
| **ELK/elkjs** | Layout only, with worker support; EPL-2.0 repository license | Optional bounded trace-layout improvement; does not replace a renderer or query engine |
| **Cosmograph / Cosmos** | Cosmograph official terms are CC BY-NC 4.0 for noncommercial use, with business licensing; Cosmos package license evidence is inconsistent | Do not add automatically; resolve the exact pinned package license and distribution terms first |

Sigma's current documentation identifies version **4.0.6** and describes WebGL
rendering for nodes, edges, and GPU SDF labels. It claims support for graphs with
tens of thousands of nodes and edges. Older descriptions of Sigma's rendering
pipeline should not be used to evaluate v4. Its performance guide also explains
why curves, translucency, picking, and unnecessary drawing primitives change the
cost of a scene.
([Rendering](https://www.sigmajs.org/concepts/rendering/),
[performance](https://www.sigmajs.org/how-to/technical/performance/),
[Sigma license](https://github.com/jacomyal/sigma.js/blob/main/LICENSE.txt),
[Graphology license](https://github.com/graphology/graphology/blob/master/LICENSE.txt))

Cytoscape's January 2025 WebGL preview reports hardware-dependent improvements
and explains style tradeoffs. Its published examples are not transferable FPS
claims for this editor. Verify the current renderer's feature support rather
than assuming every preview limitation still applies. The general performance
guide emphasizes the costs of element count, edge styles, and high pixel density.
([WebGL announcement](https://blog.js.cytoscape.org/2025/01/13/webgl-preview/),
[performance guide](https://js.cytoscape.org/#performance))

G6's documented collapse/expand behavior works with nodes and nested combos,
including aligning around the target during expansion. This is useful ready-made
interaction machinery, but adopting it would still require mapping this
project's source identities, filters, drafts, and evidence into its model.
([Behavior documentation](https://g6.antv.vision/en/manual/behavior/collapse-expand/),
[repository and license](https://github.com/antvis/G6))

Cosmograph's official licensing page explicitly restricts the free license to
noncommercial use. Separately, the observed `@cosmograph/cosmos` package page
contains an MIT statement in its README and CC-BY-NC-4.0 in package metadata.
These are different products/package evidence; a historical MIT description is
not enough to approve a current distribution. This investigation did not resolve
that conflict by inspecting a pinned package's license file.
([Cosmograph terms](https://cosmograph.app/docs-general/citing-and-licensing/),
[Cosmos package evidence](https://www.npmjs.com/package/%40cosmograph/cosmos?activeTab=readme))

## Delivery sequence and reusable boundaries

| Phase | Scope | State and next dependency |
| --- | --- | --- |
| 1. Shared bounded trace query | Application semantic roles; generic adjacency index/traversal; consistent MCP/HTTP paths and incompleteness | Implemented; independent queries still pay for a fresh source scan |
| 2. Question-led inspector and focused graph | Purpose/test actions, progressive result groups, explicit paths, known-ID access; existing layout worker and outline | Implemented; retain real-browser verification as a separate gate |
| 2a. Explicit retained list observations | Native list/progress cursors and GUI summary pages with bounded retention, visible freshness, and explicit restart errors | Implemented; avoids rescanning between pages without changing independent trace freshness |
| 3. Collection-scale indexing | Persistent source-revision-aware index, stable paginated search, typed neighbor/path queries; source coverage and index generation in responses | Proposed; requires explicit index invalidation/publication policy beyond the current transient adjacency index |
| 4. Aggregate overview and renderer experiment | Comparable Sigma, Cytoscape WebGL, and optional MSAGLJS scenes; chosen adapter and locally bundled workers | Proposed; requires representative collection queries, fixture datasets, and device matrix |

Generic indexing, traversal, cancellation, and result bounds belong in the
reusable library. Knowledge that an ADR is rationale, or that a given field
represents verification, belongs in application registrations. Both renderers
should consume the same source-qualified identities and graph result contract.
([Library boundary](../src/lib/AGENTS.md))

All proposed assets and workers can be bundled with the existing same-port
server. A separate service, CDN, graph database, or hosted layout service is not
required for these phases. This is a proposed deployment design, not a claim
that every candidate library integrates without build work.

## Measured backend baseline

The [reproducible benchmark](large-graph-benchmark.md) separates source
acquisition, edge conversion, index construction, and bounded traversal. It was
run with Bun 1.4.4 on the recorded development host using 30 warm query samples
per fixture. Queries were limited to 120 nodes, 400 returned edges, and 20,000
incident-edge inspections.

| Fixture | Nodes / declared edges | Source acquisition | Adjacency index | Warm traversal p50 / p95 |
| --- | ---: | ---: | ---: | ---: |
| Synthetic sparse graph | 10,000 / 29,999 | Excluded | 115.971 ms | 0.336 / 0.761 ms |
| Synthetic sparse graph | 50,000 / 149,999 | Excluded | 497.345 ms | 0.199 / 0.342 ms |
| Native Markdown fixture | 10,000 / 29,999 | 11,504.620 ms | 119.670 ms | 0.220 / 1.385 ms |

The native fixture held 23,559,994 source bytes and produced exactly 10,000
file-read starts with complete discovery. Acquisition includes parsing,
validation, checksums, identity checks, and header/reference projection. The
files had just been written, so this is a warm-filesystem-cache observation,
not a cold-storage benchmark. The traversal measurements use the generic walker
on an already built index; they exclude the application trace policy, HTTP, and
all browser work. The full report also records hub fixtures, first-query times,
serialization, and environment limitations.

**Source acquisition remains the next performance priority.** Independent trace
requests still take a fresh observation, so a sub-millisecond indexed walk does
not mean an instant GUI or LLM answer over 10,000 files. The current GUI only
coalesces overlapping identical requests. A reusable versioned snapshot or
incremental index needs explicit refresh, coordinated-write invalidation,
external-change handling, and visible observation metadata before it can
replace that source-read contract.

The subsequent [tool improvements](tool-improvements.md) implement explicit
short-lived list snapshots as an incremental acquisition improvement. A separate
10,000-file fixture returned three 100-record pages with 10,000 file-read starts
using cursors, compared with 30,000 using fresh offsets; continuation pages needed
no source reads. The first cursor page still scanned the full type. The raw
[pagination measurement](benchmarks/pagination-2026-11-11.json) records the fixture,
runtime, and warm-cache timing. Library pages also retain summary observations,
but ordinary editor inventories retain their 2,000-record/8 MB bounds. Independent
semantic trace calls still read sources afresh. These list snapshots neither
implement the proposed persistent collection index nor establish large-scene
rendering performance.

## Further verification before a rendering scale claim

Measure distinct operations: cold source enumeration/index construction, warm
search, reverse lookup, bounded trace, serialization, layout, initial drawing,
selection/picking, pan/zoom, label changes, and memory retained after navigation.
GPU work is asynchronous; CPU callback timings alone cannot establish frame
cost. Sigma documents GPU timing queries and render counters for that reason.
([Profiling guidance](https://www.sigmajs.org/how-to/technical/performance/))

The recorded backend benchmark covers sparse and high-degree hub fixtures at
10,000 and 50,000 nodes, including cycles. Extend performance experiments with
long chains, disconnected components, dense communities, parallel links,
missing targets, and representative mixed traceability collections. Test bounded
output against the larger collection, not only a huge all-visible scene. Verify
pagination and source limits independently of traversal limits.

Run real-browser interaction tests on at least an integrated GPU and a high-DPI
display, with exact browser, hardware, viewport, and style settings recorded.
Check cancellation, rapid focus changes, keyboard navigation, and progressive
expansion while background layout is active. Define task-based latency budgets
before comparing implementations and publish cold and warm measurements
separately.

This investigation did not run those browser benchmarks. The current execution
environment prevents browser startup with a Unix-socket `EPERM` error. Existing
DOM-only checks can validate behavior and allocation changes, but do not measure
browser layout, painting, GPU frames, or actual pan/zoom smoothness.
