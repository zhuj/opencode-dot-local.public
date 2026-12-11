# Editor rendering and layout performance

The [archive mutation pipeline investigation](archive-mutation-pipeline.md)
covers the supplied `.local.tar`, bounded native reads, incremental and deferred
indexing, compact HTTP/WebSocket publications, immediate editing feedback, and
cancellable background work.

The earlier [creation feedback and save-path investigation](editor-creation-trace.md)
analyzes the November 28 recording, adds optimistic General/Estimation creation,
and separates backend confirmation latency from interruptible editor maintenance.

This report records the initial performance phase. The next phase is documented
in [the rendering, routing and SQLite follow-up](stage2.md), with focused reports
for [the stationary-hover fix](hover-regression.md),
[overview label detail](semantic-zoom.md),
[Schematic compaction and incremental routing](schematic-refinement.md), and
[the source projection and independent writes](source-projection.md).

This investigation uses a supplied filesystem snapshot with a saved view containing **469 nodes and 1,253 edges**. Its geometry spans approximately 43,000 × 34,000 diagram units. The private project, node titles, source files, screenshots, and raw browser traces are not part of this repository.

The comparison starts from commit `290ae72142fc429d1175b455e356202ea93f85bf` on `feat/editor-reliability-no-cqrs`. The baseline distribution was built and copied before implementation changes. Both distributions run against separate copies of the same input.

## Browser results

These are medians of **three complete runs per build**. All six runs passed source-checksum and no-edit-operation assertions and produced no browser errors. The anonymous samples, ranges, bundle hashes, and environment are in [browser-measurements.json](browser-measurements.json).

| Scenario | Before | After | Observed change |
|---|---:|---:|---:|
| Cold page load, after server is ready | 5.495 s | 5.223 s | 5% less time |
| Warm page reload | 4.848 s | 5.001 s | 3% more time |
| Open generated All view | 4.320 s | 4.298 s | Essentially unchanged |
| Reopen saved view | 2.716 s | 2.482 s | 9% less time |
| Zoom, 30 wheel inputs | 8.081 s | 3.252 s | **2.49× faster** |
| Pan, 30 pointer steps | 3.830 s | 1.069 s | **3.58× faster** |
| Marquee selection, 30 pointer steps | 8.448 s | 1.612 s | **5.24× faster** |
| Open dialog and finish Layered preview | 0.748 s | 0.482 s | **1.55× faster** |
| Reopen the same completed preview | 0.715 s | 0.301 s | **2.38× faster** |
| Apply that Layered layout, including persistence | 4.149 s | 3.395 s | **1.22× faster** |

Server startup is measured separately: 2.446 s before and 2.504 s after. It is not included in the cold-page-load row. The median time from clicking Layout until the dialog's enabled Apply button was observed fell from **426 ms to 154 ms**. This does not require waiting for the preview worker.

### What changed inside the browser

| Metric | Before | After |
|---|---:|---:|
| Main-thread script during zoom | 2,206 ms | 566 ms |
| Browser SVG/document layout during zoom | 1,504 ms | 90 ms |
| Zoom tasks longer than 50 ms | 30 | **0** |
| Pan tasks longer than 50 ms | 31 | **0** |
| Marquee tasks longer than 50 ms | 45 | **2** |
| Excess blocking during marquee | 5,289 ms | 172 ms |
| p95 animation-callback duration during zoom | 80.3 ms | 22.5 ms |
| p95 animation-callback duration during pan | 77.6 ms | 23.4 ms |
| Active DOM elements at the normalized zoom position | 27,950 | 5,721 |
| Extra layout workers on reopening a completed preview | 1 | **0** |
| Extra layout workers on Apply after that preview | 1 | **0** |

Counts and durations in this table are medians; p95 rows are medians of the per-run p95 values. Animation callback duration is not frame rate. The source model still contains all 469 nodes and 1,253 edges. At the measured camera position, eight node groups and 164 edge groups remain attached, including overscan and interaction exceptions; the other groups are retained offscreen. This removes approximately **80% of active DOM elements** at that position, without changing view membership.

Cold/warm loading and opening All have not gained comparable speed. Warm reload ranged from 4.780–5.187 s before and 4.920–5.881 s after; three samples do not establish a statistically significant regression or improvement. Initial Fit also now shows the complete wide diagram, whereas the old minimum zoom could leave most of it offscreen. The interaction comparison normalizes the camera explicitly; initial loading reports the actual behavior of each build. Loading and saving still take several seconds; source acquisition and persistence are the next profiling targets.

### Schematic Arrange + route

The final build's actual Schematic dialog completed the entire dense view. These are **one observation per build**, using Arrange + route, Staggered, Right, spacing 72, label captions, and the default routing-space policy. The baseline used its original compact strategy; the candidate used the new **Auto** construction. The retained worker inputs have identical document and profile hashes. This comparison includes a deliberate layout-space tradeoff, detailed below.

| Browser observation | Before | After |
|---|---:|---:|
| First Arrange + route preview | **Timed out at 90 s** | **1.462 s** |
| Matching worker returned a plan | No | **1.000 s** |
| Reopen the completed preview | No completed baseline preview | **0.308 s**, no extra worker |
| Apply the completed preview | No completed baseline preview | **2.676 s** application completion, no extra worker |
| Persistent saves on Apply | Not reached | Exactly one |
| Result | No plan returned | **469 moved nodes, 1,253 routed edges, zero warnings** |

The baseline displayed its timeout at 90.625 s. A completed 1.462-second preview is more than 61 times faster than that lower bound; the baseline's actual time to a completed result is unknown. The candidate Apply harness took 5.129 s including later canvas settling and a fresh checksum/revision check. The application's 2.676-second completion boundary is narrower. The spinner and enabled Apply button were observed; the preview finished before the delayed progress bar was due.

The width/height tradeoff is substantial. These dimensions are in diagram units; node extents and complete routed-graph extents are distinct:

| Geometry | Width | Height |
|---|---:|---:|
| Original saved node positions | 42,811 | 34,145 |
| Rightward Auto: node positions | 5,492 | 103,556 |
| Rightward Auto: complete routed graph | 20,702 | 103,562 |
| Downward Auto: node positions | 240,584 | 2,123 |
| Downward Auto: complete routed graph | 240,732 | 9,684 |

Routed-graph dimensions include node envelopes and route vertices, excluding caption boxes. Both directions preserve primary semantic rank coordinates and peer-rank equality. The applied geometry audit reconstructs final named-port/body anchors and checks all 1,253 routes against every node obstacle, the original semantic-sharing predicate, and a near-parallel middle-run guard. Both directions have zero violations, unchanged planner inputs/profile, and an exact no-op on repeated layout. **Keep compact placement** is available when this expanded drawing is undesirable; it does not promise the same routing speed.

A separate final-build check pans the newly arranged graph at 50% zoom around the same highest-degree node. Thirty trusted pointer steps took 1.395 s, with the exact expected 240 × 100-pixel displacement, no extra workers or writes, and an unchanged checksum/revision. There were three long tasks totaling 407 ms, with a maximum of 302 ms. This is an after-layout diagnostic, not a matched before/after comparison: the baseline did not produce an arranged plan. Full input/build hashes and timing boundaries are in [schematic-arrangement-browser-measurements.json](schematic-arrangement-browser-measurements.json).

### Schematic routing at the existing positions

The actual Schematic dialog was measured separately from the default Layered dialog. These are **one observation per build**, with the same full saved view, `route-only`, Staggered, Right, spacing 72, captions from labels, and preserved pins/manual routes. The worker deadline remains 90 seconds. Full timing boundaries and frozen main/worker/native asset hashes are in [schematic-browser-measurements.json](schematic-browser-measurements.json).

| Browser observation | Before | After |
|---|---:|---:|
| First Schematic Route only preview | **Timed out at 90 s** | **71.139 s** to a completed preview |
| Matching worker returned a plan | No | Yes, in 70.785 s |
| Reopen the completed preview | No completed baseline preview available | **0.321 s**, no extra worker |
| Apply the completed preview | No completed baseline preview available | **2.987 s** reported by the application, no extra worker |
| Persistent saves on Apply | Not reached | Exactly one |

The Apply harness took 6.631 s including subsequent canvas settling and a fresh source/revision check; that wider boundary is distinct from the application's 2.987-second completion boundary. Preview and cached reopen left the source checksum unchanged. Apply incremented the revision exactly once. The existing spinner, delayed progress bar, and enabled Apply button were checked while the real worker was busy.

The browser returned **1,186 replaced routes and 67 retained routes with warnings**. It did not replace every route at the original node positions. Those warnings concern blocked endpoint departures/fans, distinct lanes, and blocked obstacle corridors. The same 67 warnings appear on the first preview, cached reopen, and Apply; 201 console warning messages therefore represent 67 retained routes, not 201 distinct failures.

The changed routes pass the independent exact-overlap, obstacle, coordinate, and rounding checks; all retained geometries are unchanged. This conservative result does not provide Auto's stronger visual-separation guarantee. An additional geometric diagnostic flags 325 later generated routes for a parallel run with a positive gap below three units and more than 24 units of overlap, after trimming 48 units from both ends. This is not a count of illegal overlaps or all affected edges: exact shared trunks are excluded, and a long legal terminal fan can extend beyond that trim. The original 22 overlapping node envelopes also remain unchanged in Route only. Auto's applied full-graph audit has zero such proximity flags and zero node-envelope overlaps.

The final Bun run replaces 1,187 routes and retains 66, one fewer than the browser. The retained full document/profile objects are equal, and the effective planner options are equivalent: the browser adds only its dispatch field and an empty role map where the saved view has no role overrides. Of the 1,186 routes generated by both, 1,089 have identical route/label geometry and 97 differ; Bun additionally replaces one route that the browser retains. These are observed runtime/packaging variations whose numerical cause has not been established. Each generated subset passes the independent exact geometry audit. Auto, in contrast, has identical node bounds and all 1,253 route/label geometries between the two environments. Full payloads and plans remain private.

### Isolated planner measurements

These measurements use disposable Bun processes and the same full model/profile input. They exclude browser rendering and persistence. Candidate Right results are medians of three fresh-process repetitions; Down is one observation. A baseline timeout covers the whole child process, so the comparison keeps planner time and process time separate.

| Operation | Baseline process result | Candidate planner | Candidate whole process | Returned result |
|---|---:|---:|---:|---|
| Arrange + route, Right, default routing space | Timed out at 90 s | **1.199 s** | **1.309 s** | 469 moved, 1,253 routed, zero warnings |
| Arrange + route, Down, Auto | Not measured | **1.270 s** | **1.359 s** | 469 moved, 1,253 routed, zero warnings |
| Route only, Right | Timed out at 90 s and again at 180 s | **56.808 s** | **56.921 s** | 1,187 routed, 66 retained with warnings |

The full-process Route-only comparison establishes a conservative improvement of more than **3.16×** over the 180-second lower bound. The baseline's time to a completed plan is unknown. Candidate route geometry is identical across each three-run group. The Right and Down Auto plans both repeat as exact no-ops after Apply.

The Arrange baseline was rerun with the corrected disposable-worker exit: ELK can leave its in-process shim alive after a calculation, so the harness explicitly exits only after flushing its result and any private plan file. The final baseline still reached its 90-second deadline without a completed result. Route-only never starts ELK, and completed candidate runs exited normally under the earlier lifecycle; its retained 90/180-second baseline observations are valid independently of that correction. Full samples, source/input/WASM hashes, validation definitions, and audit counts are in [schematic-measurements.json](schematic-measurements.json).

## What the supplied trace establishes

The 23.134-second recording contains zooming, hover, marquee selection, and panning. It does not capture a cold application load or establish a graph-layout algorithm duration.

| Observation | Captured value |
|---|---:|
| Main-thread busy time | 12,849 ms (55.54%) |
| Tasks longer than 50 ms | 56 |
| Blocking work beyond the first 50 ms of each long task | 8,222 ms |
| Animation callbacks | 80, including 49 longer than 50 ms |
| Animation callback median / p95 | 111.50 / 149.05 ms |
| Browser document/SVG layout | 1,145 ms |
| Paint interval union | 964 ms |
| Live DOM elements | 27,908–28,152 |
| Forced browser layout on marquee release | 109.33 ms |

All 49 expensive animation callbacks contain graph-render traversal and edge-routing samples. None of the 31 fast callbacks does. Sampled rendering, line-drawing, and routing costs nest inside each other; adding them would double count work. Likewise, nested Paint events sum to 1,875 ms, but their actual interval union is 964 ms.

The marquee release walked every edge, queried its SVG path, and called `getBBox()`. That path forced synchronous layout of the document. Whole-scene rendering on viewport changes also recalculated routes, label positions, markers, and named-slot placement without a graph edit.

## Implemented work

### Reuse unchanged geometry

The scene painter now also handles ordinary viewport and hover updates. It keeps the real SVG and its virtual DOM in agreement. Changes to selection, text, styling, topology, unsupported children, or other visual inputs retain the normal GLSP rendering path.

Named-slot placement is cached per live graph. Routes and complete edge geometry are cached per live edge. Captured inputs include mutable coordinates, endpoint owners and ancestors, dimensions, shape, anchor corrections, schema order, explicit bends, and port sides. A changed input invalidates the relevant result. Route arrays are copied before returning them because GLSP postprocessors can mutate a route.

These caches use weak keys and retain only the latest derived result for each live graph or edge. They do not cache filesystem observations or change revision/checksum guards.

The viewer also owns and removes its resize subscription when a canvas closes. The upstream anonymous subscription retained old viewers across view switches; disposal now clears the painter and virtual DOM and ignores late redraws. Repeatedly opening views therefore does not accumulate those viewer subscriptions and their cached scenes.

### Keep offscreen SVG out of document layout

When a whole node or edge group is outside the viewport and its overscan margin, the painter temporarily detaches its DOM subtree. It retains the original model, virtual DOM, and real DOM nodes. A comment preserves the position in the child order, so returning to the area restores the same group without reconstructing it.

Bounds are captured after a complete render and include external captions, ports, markers, and curves. Selected and hovered elements stay attached. Unsupported or unmeasurable geometry stays attached. Geometry changes discard unsafe edge bounds, and font loading invalidates the shortcut. The complete DOM is restored before an ordinary virtual DOM patch; bounds/export renderers retain their normal path.

This matters because Chromium still performs SVG layout within `display: none` groups in the measured workload. Detaching complete offscreen groups reduces browser layout work as well as application rendering work. It does not reduce the number of objects in the model or promise a smaller retained heap. At Fit, when the whole diagram is visible, there is little to cull.

### Coalesce gesture previews

Pointer movement retains the newest update for the next animation frame. Pointer-up synchronously flushes its final coordinates. Escape, cancel, blur, and disposal cancel queued work. Drag-threshold tracking still records an out-and-back gesture within one frame.

Panning uses screen-coordinate deltas without hit tests or SVG matrix reads for each movement. Marquee selection uses cached mathematical bounds of the exact serialized route path, including quadratic and cubic extrema and serialization precision. It no longer queries and measures every edge in the DOM. Gesture overlays and incident-edge previews reuse elements between frames.

### Reuse a completed layout preview

A bounded cache connects completed dialog previews and Apply. Its key includes the model ID, revision, checksum, view ID, complete profile, and complete layout options. An in-place profile edit also changes the key. A result is copied through JSON so a consumer cannot mutate the retained plan.

The cache holds at most four entries and four million serialized characters, including keys. Oversized results are returned without being retained. Errors and canceled calculations are not cached. In-flight work is not shared, so canceling a dialog cannot cancel an Apply job.

Apply still captures its current snapshot, checks whether the view or geometry changed, and submits with the existing revision/checksum guard. Reusing a calculation grants no additional permission to write stale state.

### Construct routing channels for dense movable views

Schematic now has a persisted **Routing space** choice. **Auto** can expand a dense view into separate routing bands; **Keep compact placement** retains the selected Staggered or Banded placement and its conservative routing search. Both the editor and HTTP/MCP layout inputs use the same `routingSpace: 'auto' | 'compact'` option. Older saved settings remain valid without a migration.

The construction applies to Arrange + route with at least 128 nodes, at least as many edges as nodes, a complete supported projection, all nodes selected, and no effective pins or preserved manual/fixed routes. It keeps the primary semantic rank coordinate, explicit order hints, and annotation rails. It expands the cross axis and allocates six-unit routing tracks. Matching endpoint groups can share their initial or final trunk; each edge gets a separate middle track. The result remains rounded orthogonal geometry.

This is a space/performance tradeoff, not an equivalent compact drawing. The dialog explains the larger footprint and labels a preview that uses extra routing space. Thin, non-scaling thumbnail strokes keep the fitted overview visible even when its coordinates span more than 100,000 units; text and the main diagram keep their normal scale. The choice is saved per view. Route only does not move nodes in either mode, and protected or partially selected diagrams keep the conservative strategy.

Every constructed path passes endpoint, obstacle, coordinate, bend-count, reserved-terminal, and exact semantic-overlap checks. An additional guard rejects long middle runs that are mathematically separate but visibly inseparable. If any candidate fails, the entire expanded placement is discarded before trying compact routing. Canonical ordering and a stable origin make repeated application a geometry no-op instead of gradually moving or expanding the view.

Diagnostics include channel attempts, accepted and rejected routes, endpoint groups, and full layout dimensions. The preview and Apply completion logs include these statistics and elapsed time. No source document or profile is changed during planning.

### Reduce search at existing or protected positions

Large diagrams first try short, obstacle-checked corridors and a compact search grid. This reduces exploration of equivalent paths through empty space. Every candidate must pass the existing endpoint, clearance, bend-count, coordinate-range, and semantic-overlap checks. The original detailed grid and native router handle residual cases. Small diagrams, explicit parallel-edge tracks, and self-loops retain their native routing path.

Accepted route segments and reserved endpoint departures are indexed once per routing run. The spatial index only narrows candidates; the final overlap predicate is unchanged. It still requires matching source or destination, title/port name, and edge type, with sharing confined to a continuous prefix or suffix at that common endpoint. Shared middle segments remain invalid, and point crossings remain allowed. New output retains rounded orthogonal geometry.

The work stays in the existing disposable layout worker, with progress updates and cancellation. Diagnostics report how many initial candidates passed, how many edges required native routing, and how many repairs were attempted. These computation counters accumulate across arrangement retries. Final routed/failed counts describe the returned result. If moving nodes leaves an unroutable connection, the existing safety fallback keeps the original positions and retries routing; a route it still cannot replace is kept with a warning. The constructive dense-view path described above precedes this search when its eligibility and validation checks succeed.

### Fit large imported views correctly

The previous 10% zoom floor could clamp a calculated fit after its scroll offset had been computed. On this input, most of the graph then appeared offscreen. The supported zoom range now accommodates the actual fit, and the zoom buttons use the same minimum. The wheel listener compares the actual clamped zoom value, avoiding an upstream absolute tolerance that would stop wheel zoom too early at these smaller scales.

Initial model opening fits the view in one update instead of animating through repeated intermediate scene renders. The user's Fit button keeps its animation.

## Measurement method

Final measurements use Bun 1.4.5 and Chromium 158.0.8127.0, a 1600 × 1100 headless viewport, and the same browser flags for both builds:

```text
--no-sandbox --disable-dev-shm-usage --no-zygote --disable-gpu
```

This is a controlled software-rendering environment, not a prediction of absolute timings on a particular desktop GPU. CPU-heavy benchmarks run serially. Application/cache startup is cold for each repetition; the operating system's filesystem cache is not flushed.

The harness copies the project before starting the editor. It excludes derived caches, SQLite files, transaction directories, and locks, and disables external embeddings in the copied benchmark configuration. Source documents are identical for both builds. The input project is never edited.

Navigation measurements normalize both versions to 50% zoom and center the same node with the highest degree using the editor's existing Find controls. Thirty wheel events use equal opposing deltas; panning and marquee selection use thirty trusted pointer steps. The same 120 ms viewport-settling floor and presented-frame checks apply to both builds. Model membership and active DOM counts are distinct measurements.

The report separates wall time from Chromium's main-thread Script, Layout, Style, and Task durations. These durations overlap and must not be summed. Layout-worker time is recorded separately because it is not main-thread script time. Repeated-run medians are reported with sample counts; timeouts are lower bounds, not invented completed durations.

Hash comparisons also require the same encoding. Engine input-file hashes cover the original file bytes; its parsed-input, plan, and operation hashes use ordinary `JSON.stringify` property ordering. Browser payload hashes recursively sort object keys before serialization, preserving array order. Different hashes across those encodings do not establish different input values; the cross-environment parity checks compare the parsed objects and effective options directly.

### Why the benchmark does not force SwiftShader

An initial test configuration used ANGLE/SwiftShader. A diagnostic pan recording spent 37.53 of 39.24 seconds in GPU raster-flush intervals, including individual waits of 13.55, 8.11, 7.84, and 6.93 seconds. Host and renderer timers continued running. The trace locates the blocked raster stage but cannot identify the internal driver cause.

Repeating the same trusted input with GPU disabled removed those multi-second waits. The baseline and candidate each received 30 pointer movements and reached the same viewport transform. Both builds therefore use the GPU-disabled configuration for the final comparison. This changes the test browser configuration; the application does not alter a user's graphics settings.

## Reproduce

Build each revision and preserve its distribution in a separate directory. Make its runtime dependencies resolvable, for example by keeping the distribution next to the matching checkout's `node_modules` or linking that dependency directory into the distribution copy.

From a checkout with dependencies installed:

```sh
CHROMIUM_PATH=/path/to/chromium bun scripts/benchmark-editor.ts \
  --project /path/to/private-project \
  --dist /path/to/baseline-dist \
  --model YOUR_MODEL_ID \
  --view YOUR_SAVED_VIEW_ID \
  --nodes 469 \
  --output /path/to/private-results/baseline \
  --runs 3
```

Repeat with the candidate distribution and a different output directory. Run the two builds serially with no other profiling or heavy computation. The saved view must contain nodes. The script writes per-run metrics, server logs, and screenshots. Keep these artifacts private when the model contains private information.

The distribution asset hash, browser version, runtime version, viewport, camera policy, flags, and input counts accompany the raw measurements. `--scenarios` accepts a comma-separated subset of `load,navigation,zoom,pan,marquee,preview,apply` to isolate a particular workload.

The preview and Apply scenarios use the dialog's default algorithm and record its name. For the supplied view this is Layered. Navigation and selection scenarios assert that no persistent operation was sent and that the source checksum is unchanged. Marquee selection starts on a verified blank point and checks that a marquee overlay was actually created.

### Measure Schematic independently

The engine harness accepts saved model/profile JSON or the corresponding API response envelopes. It starts a disposable Bun process for each repetition so its deadline can stop a native WASM calculation. Use the same input, options, dependencies, and timeout for each revision:

```sh
bun scripts/benchmark-schematic.ts \
  --input /path/to/private-model.json \
  --profile /path/to/private-profile.json \
  --view YOUR_SAVED_VIEW_ID \
  --engine-root /path/to/baseline-checkout \
  --label baseline \
  --operation route-only \
  --arrangement staggered \
  --direction right \
  --spacing 72 \
  --routing-space auto \
  --runs 3 \
  --timeout-ms 90000 \
  --output /path/to/private-results/baseline-schematic.json
```

Repeat with the candidate checkout, then repeat both with `--operation arrange-route`. The script records source/input/WASM hashes, elapsed and CPU time, stage boundaries, route counts, and anonymous warning categories. `--plan-directory /path/to/private-plans` additionally saves the complete plans for a geometry audit; those files may contain private identifiers and geometry. `--induced-nodes` is only for explicitly labeled subgraph experiments and must not be reported as a whole-view result.

An engine timeout covers process startup as well as planning. A completed observation separately records planner time and total process time. Browser-worker measurements use their own clocks and must remain separate from Bun measurements.

## Verification and limits

The final source passes complete TypeScript checking and **114 focused tests across 17 files**. These exercise route and slot invalidation, mutable return isolation, exact curve bounds, coalescing/release/cancellation, retained scene geometry against a full render, selected control sizes, completed-plan eviction, rejection of stale Apply results even on a cache hit, channel guards, compact/protected fallbacks, repeat-layout stability, and JSON/YAML settings compatibility. The editor build and formatting/lint checks for the three benchmark/regression scripts pass. Browser tests cover real input and persisted geometry.

The synthetic browser regression suite is reproducible with:

```sh
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-geometry-ui.ts
```

It checks final pointer-up coordinates with an animation callback deliberately held, exactly one persisted move, cancellation without a late write, out-and-back drag thresholds, incremental geometry against a complete reload, fixed-size hit targets under zoom, marquee containment, label/style refresh, offscreen re-entry, and Fit on a 43,000-unit-wide view. Held callbacks are a correctness check, not a performance measurement. Additional unit tests verify repeated viewer disposal, precise wheel limits, and spatial-index parity across cell boundaries, near-collinear lines, diagonal lines, and overflow entries.

Browser document layout and graph layout are different workloads. A faster renderer does not by itself accelerate semantic obstacle routing. Conversely, moving a graph algorithm to a worker keeps the UI responsive but does not reduce the algorithm's computation. Both paths are measured independently here.

## Further work suggested by the measurements

Opening and saving still take several seconds. The next useful investigation is a stage-by-stage measurement of source discovery, profile construction, projection, and persistence. Any cache in that path needs explicit invalidation by source version and external edits; it should preserve the existing freshness checks and single-writer behavior.

At Fit, all 469 nodes and 1,253 edges are visible, so offscreen culling has little effect. For larger working views, semantic zoom could omit unreadable captions and editing handles at low zoom, and collection summaries could reduce the number of visible objects. Those are deliberate display changes and remain proposals. A Canvas/WebGL overview is also a separate renderer project; it is not necessary to obtain the measured interaction improvements in the current SVG editor.

The current layout cache reuses exact completed inputs. Reusing a previous route after a graph edit would require identifying all affected endpoints, obstacles, semantic-sharing groups, and preserved manual paths. Incremental routing is a useful next experiment, but it must be validated against complete routing before it can replace it.

The new channel construction also provides a fast valid starting point for a later compaction pass. Packing independent routing bands closer together could reduce the expanded footprint, but every move would need to recheck endpoint placement, obstacles, and terminal-only sharing. A bounded optional refinement should preserve the completed fast plan if it runs out of time.
