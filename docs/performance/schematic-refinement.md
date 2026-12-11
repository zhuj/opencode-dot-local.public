# Schematic compaction and incremental routing

This change adds two stages to the existing Schematic planner. Auto can now pack its validated routing bands into a substantially smaller drawing. Route only can validate and retain existing automatic routes, then search only for the routes affected by a local edit.

On the supplied 469-node, 1,253-edge view, the complete Right arrangement occupies **80.11% less area**, and Down occupies **74.56% less area**, than the previously published Auto implementation. The extra compaction pass adds about **0.48 seconds** and **0.65 seconds** respectively. All 1,253 connections remain routed, with no warnings or geometry violations.

For six incremental scenarios, the candidate completes in **0.460–0.529 seconds including process startup and imports**. The previous implementation did not complete any of those identical scenarios within the measurement's 20-second process deadline. That establishes conservative improvements of **at least 37.8×–43.8×** for these measured cases. The timeout is a measurement limit; the reference's completed runtime is unknown.

The complete samples, source and input hashes, options, diagnostics, and audit summaries are in [schematic-stage2-measurements.json](schematic-stage2-measurements.json).

## Complete layout: less space, with bounded additional work

The reference is commit `8fe637e`, which already contains the fast expanded Auto channel layout. The candidate is an immutable checkout of `98825a5` with only the algorithm, focused test, and benchmark helper changes listed in the measurement JSON. Ongoing backend changes were excluded from that checkout.

Both sides use the same original model/profile, spacing of 72, staggered arrangement, visible labels, and Auto routing space. Each timing is the median of three fresh Bun processes. The time below is the planner call itself; process timings and every sample are also recorded in the JSON.

The measurement JSON contains direction-specific medians and extents, all three samples, and both timing boundaries.

The Right drawing becomes 56.49% narrower and 54.29% shorter. Down becomes 54.63% narrower and 43.93% shorter. Dimensions are diagram units, measured over node envelopes and all route vertices; caption boxes are excluded consistently on both sides. The result is still a large drawing, so these reductions do not imply that every label is readable at Fit.

The existing expanded construction gives every node its own cross-axis band and every edge a separate outer track. Those choices make routing straightforward, but consume substantial space. The refinement changes two things:

- **Pack peers into shared rows across different ranks.** A row holds at most one peer from each semantic rank. All nodes keep their primary rank coordinate. Nodes at one rank keep explicit order hints, with occurrence IDs as the deterministic tie-breaker. Annotation nodes retain their outside rail. Down uses the transposed construction, so its semantic Y ranks remain intact while X supplies the packed rows.
- **Reuse an outer track only for disjoint intervals.** Each side has its own track allocation. Two edges may use the same track coordinate only when their occupied intervals, including padding, do not intersect. A track coordinate being reused does not create a shared continuous segment.

Named endpoints first leave their own node through a short side gutter, then enter a clear band outside the complete row. Different endpoint groups receive separate gutters and bands. Matching endpoint groups may retain a continuous common terminal trunk. All candidate paths still pass the existing obstacle, endpoint-reservation, exact semantic-sharing, and rounded-routing checks. Constructed channels additionally reject long visually inseparable parallel runs.

### A complete valid fallback remains available

Auto first constructs its complete expanded result. Refinement then tries packed rows and compact tracks. If that candidate cannot be accepted, it may try track reuse alone at the expanded node positions. A candidate replaces the expanded plan only when:

- Every requested edge has a validated route.
- Node envelopes, including isolated nodes, do not overlap.
- It introduces no additional warnings.
- Neither routed dimension increases, and total routed area decreases.

Both optional attempts share a deterministic budget of 200 million comparison units. Geometry validation precharges a conservative comparison envelope; track allocation and caption queries also charge inspected candidates. This is a work measure, not a promise about milliseconds or the cost of every runtime instruction. The measured Right and Down refinements consume about 109.9 and 110.0 million units.

If the budget expires at any point, including after geometry is complete but during caption placement, the entire partial candidate is discarded. The complete expanded result remains the returned plan. Focused tests exercise both early exhaustion and late caption exhaustion.

The existing eligibility gate remains: Auto's channel strategy applies to dense, complete, fully movable views with supported objects. Partial selections, effective pins, preserved manual routes, unsupported occurrences, and other retained routes keep the conservative path. **Keep compact placement** remains the explicit opt-out; no new public layout option is required for this refinement.

## Incremental routing: retain freshly validated geometry

Existing geometry is used as a candidate from the current snapshot. There is no persistent cross-version route cache and no additional source writer.

Before keeping an automatic rounded route, the planner reconstructs its current node or named-port anchors and validates the whole path against the current graph. That checks coordinates, outward departure, current node and port envelopes, neighboring tabs, allowed local terminal fans, and obstacle crossings. It also checks semantic sharing against already retained paths using the current relationship type, authored title, port name, and source/destination.

A moved node must not turn an old distant bend into a long diagonal terminal. Body endpoints also require a first bend outside the current body on a valid outward normal. That prevents an old inward self-loop from exploiting the ordinary endpoint obstacle exemption.

Validated paths become fixed geometry for the remaining routing pass. Invalidated and new routes use the existing route search and exact validators. Caption placement is recomputed using the current text and geometry. Manual routes and explicit selection boundaries retain their existing protection.

### Six controlled local-edit scenarios

Every scenario starts from the same **previous Auto result**, applied to the supplied original view. This isolates incremental reuse from the new compaction geometry. The generic fixture preparer checks each resulting document structurally and semantically before it emits it.

Each candidate has three fresh-process observations. Each costly reference case has one bounded observation. All cases contain 1,253 edges; the isolated-obstacle case has 470 nodes, and the other cases have 469.

The scenarios are: no edit; a 24-unit move of one connected node; a changed edge title; a changed compatible edge type; a changed source-slot name/envelope; and an isolated obstacle inserted through an existing route corridor. The measurement JSON gives each scenario's planner/process medians and reused/rerouted counts. All six reference cases returned no complete plan within their 20-second measurement deadline.

The last scenario places the obstacle where it intersects existing routes without overlapping any existing node envelope. The type scenario gives the new compatible type the necessary endpoint schema permissions. These details matter: an invalid fixture cannot establish useful routing performance.

Every candidate returns all 1,253 usable routes with zero failed routes and zero warnings. The unchanged case produces no operations. The slot-name case also produces no operations because its existing routes remain valid after fresh validation. The three changed routes after a node move, and the four changed routes around the new obstacle, are recomputed while all other valid geometry is retained.

The speedup lower bounds use **matching subprocess boundaries**. The reference's 20-second deadline covers startup, imports and execution. Therefore it is compared with the candidate's total subprocess median, not with the smaller planner-only figure. The reference's planner runtime and eventual output are unknown because it was terminated without a completed plan.

## Geometry and stability verification

The final candidate plans are checked against applied geometry reconstructed independently from the output document. The audit uses the original exact semantic-sharing predicate rather than relying only on the optimized routing index.

For Right, Down, and all six incremental scenarios, the final audited output has:

- All 1,253 paths present and rounded.
- Zero forbidden positive-length overlaps, obstacle crossings, invalid coordinates, or non-orthogonal core segments.
- Zero mismatches between final port-side choices and the saved routing points.
- Zero node-envelope overlaps, including the inserted isolated obstacle.
- Zero additional near-parallel diagnostic flags on these measured outputs.
- Unchanged planner input and profile.

Both arrangements also retain every semantic primary-rank coordinate and peer-rank equality. Applying either final plan and running the same options again produces **zero operations**, with no node or edge changes and no input/profile mutation. All three fresh samples for each candidate scenario produce the same operation geometry hash. Each final plan hash matches its independently audited plan.

The semantic grouping rules remain authoritative. A continuous shared segment must belong to a common source or destination, match the authored title/port name and edge type, and remain part of a continuous prefix or suffix at that endpoint. Shared middle segments remain forbidden. Point crossings remain permitted.

Twenty-nine focused tests cover the new stages and the existing channel eligibility/fallback behavior. They include budget rollback, rank/order and annotation handling, isolated nodes, differing port-envelope widths at one semantic rank, late caption exhaustion, unchanged reuse, node moves, new obstacles, semantic title/type changes, changed or removed ports, malformed/manual routes, and the inward body self-loop case. The frozen algorithm checkout passes the complete diagram typecheck.

### Diagnostic counters

`routedEdges` describes the final usable automatic paths and includes validated reused routes. `reusedRoutes` counts paths retained after fresh checks; `invalidatedRoutes` counts stored candidates that require routing again.

`channelRoutedEdges` is a work counter across attempts. On the measured complete arrangements it is 2,506 because both the expanded fallback and compacted candidate route 1,253 edges. That does not mean the final view contains duplicate routes. `channelRoutingAttempts`, `compactionMode`, the before/after extents, and the comparison-unit budget explain which work was done and which complete plan was accepted.

## Limits retained from the earlier routing work

Incremental reuse helps when valid automatic rounded paths already exist. It does not eliminate the expensive initial conservative routing problem on the original view without those paths. The previous report's initial Route-only result retained 66 unresolved routes in Bun and 67 in the browser; this change does not claim to resolve that initial-search limitation. The earlier measurements remain in [schematic-measurements.json](schematic-measurements.json).

The conservative route search also keeps its existing exact-overlap rules. Although every corrected measured incremental output has zero near-parallel flags, that is not a universal promise that Route only provides the stronger channel clearance of a complete Auto construction. Explicit manual/unselected routes remain protected, and routing is limited to the requested scope.

The optional compaction budget governs the refinement attempts. The unchanged conservative path can still use expensive native routing outside the complete-view Auto gate. The six reference incremental measurements were censored at 20 seconds, so they establish lower bounds rather than exact completed runtimes.

## Reproduce the comparison

The fixture and benchmark helpers operate on local JSON. Use a private output directory because generated model/profile files and raw plans contain the full graph. The aggregate reports contain hashes, counts and timings.

First obtain one complete reference Auto plan using [benchmark-schematic.ts](../../scripts/benchmark-schematic.ts). Then use [prepare-schematic-incremental.ts](../../scripts/prepare-schematic-incremental.ts) to apply that plan in memory and prepare the same six edits:

```sh
bun scripts/prepare-schematic-incremental.ts \
  --input /private/model.json \
  --profile /private/profile.json \
  --view VIEW_ID \
  --seed-plan /private/reference-plan.json \
  --output-directory /private/incremental
```

Run each generated model/profile pair against the reference and candidate engine checkouts. Keep all effective layout options identical and execute samples serially:

```sh
bun scripts/benchmark-schematic.ts \
  --input /private/incremental/move-node.model.json \
  --profile /private/incremental/move-node.profile.json \
  --view VIEW_ID \
  --engine-root /checkouts/candidate \
  --operation route-only \
  --direction right \
  --routing-space auto \
  --runs 3 \
  --timeout-ms 20000 \
  --output /private/candidate-move-node.json \
  --plan-directory /private/candidate-move-node-plans
```

Use `--operation arrange-route` with the original input for the complete layout comparison. Repeat both Right and Down. The benchmark records source and WASM hashes, input hashes, planner and subprocess timings, work counts, warning categories, and output geometry hashes; it also rejects planner input/profile mutation. Its worker explicitly exits after flushing a completed result, so an idle runtime helper cannot masquerade as a routing timeout.
