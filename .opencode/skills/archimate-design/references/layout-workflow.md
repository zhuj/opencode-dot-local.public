# Design and lay out an ArchiMate view

## Contents

- [Scope and invariants](#scope-and-invariants)
- [Choose the question and axes](#choose-the-question-and-axes)
- [Plan the geometry](#plan-the-geometry)
- [Route and label](#route-and-label)
- [Review and deliver](#review-and-deliver)
- [Repair an existing diagram](#repair-an-existing-diagram)

## Scope and invariants

Use this procedure for new diagrams, automatic layout prompts, and repairs of
unreadable views. It is original advisory practice, informed by the primary
sources in [layout sources](layout-sources.md). Formal relationship rules remain
in the core `archimate` skill and the model's declared edition.

Keep three records separate:

| Record | Contains | Can a layout-only operation change it? |
|---|---|---|
| Semantic model | Element and relationship IDs, types, source/target, access mode, names, evidence, architecture state | No |
| View | Selected model references, occurrence IDs, visible relationships, declared grouping and omissions | Only within the requested view scope; disclose filtering |
| Geometry | Bounds, order, bands, attachment points, waypoints, text placement | Yes, subject to the view's contract |

An algorithm's temporary ranks, dummy vertices, reversed edges, or shared routes
belong to the layout computation. Never serialize them as new model concepts or
changed semantic endpoints. A drawing can contain a back arrow while preserving
a clear forward reading order. See the [ELK author's algorithm explanation](https://eclipse.dev/elk/blog/posts/2025/25-08-21-layered.html)
for the distinction between cycle breaking and final geometry.

For a pure re-layout, snapshot the semantic records before editing and compare
them afterwards. If a modeling defect is discovered, report it separately and
make an explicit semantic repair only within the task's authorization.

## Choose the question and axes

1. Write one reader question and completion condition. Choose the intended
   viewport or export size. Use evidence to distinguish current from proposed
   architecture; do not let a tidy diagram disguise unknowns.
2. Select the smallest useful model subset. Include the relevant relationships,
   not every reachable node. Record important omissions and link a detail view.
3. Choose a recipe from [layout patterns](layout-patterns.md). Decide whether the
   story is progression, support, decomposition, information, or comparison.
4. State what horizontal and vertical position mean. If position has no domain
   meaning, say that it serves readability only.

| Phrase in the request | Resolve into a drawing decision |
|---|---|
| “Layered, left to right” | Usually x = progression, y = support/information bands; confirm from the question |
| “Process, data, component from left to right” | May mean x = those three categories, with related items aligned by row; no implied temporal sequence |
| “Application landscape” | Choose domain/ownership groups or integration neighborhoods, not an invented total order |
| “Show dependencies” | Name the relationship kinds and traversal direction; do not treat every edge as sequence |
| “Make it cleaner” | Preserve meaning and existing anchors; diagnose collisions and ambiguity before moving everything |

Prefer an explicit reasonable assumption over stopping for a trivial choice.
Ask only if the interpretation changes the model or the decision being answered.

For 3.x, business/application/technology bands are a familiar convention. A
layered viewpoint need not have a fixed number or order of bands; the older
[Visual Paradigm guide](https://s.visual-paradigm.com/support/documents/vpuserguide/4455/4456/86488_layeredviewp.html)
explicitly describes its example as non-prescriptive. For v4, distinguish
geometric bands from the language's domains and common behavior vocabulary;
see [the version explanation](https://bizzdesign.com/blog/archimate-4-changes).
Never relabel a 3.2 template as v4 without mapping and validation.

## Plan the geometry

1. **Measure before placing.** Set the real font, useful names, wrapping, icon
   area, padding, and container header size. Use conservative estimates only
   when actual text measurement is unavailable, and record that limitation.
2. **Lay out the main story.** For a process view, order only relationships that
   actually establish progression. Triggering and Flow are different claims:
   choose Triggering for initiation/order and Flow for transfer. A Flow edge
   alone does not prove execution sequence.
3. **Handle cycles explicitly.** Identify feedback or mutual dependence. Keep
   an ordered main path and reserve a return corridor, or use a peer/cooperation
   view if no primary path exists. Do not delete or reverse a semantic edge to
   obtain a directed acyclic graph.
4. **Add support bands or category columns.** Place data and performers near the
   behaviors they explain. Assignment/Access/Serving/Realization generally
   influence proximity and routes, not the chronology ranks.
5. **Place shared concepts deliberately.** Use one central occurrence while
   traces remain readable. If the tool supports additional occurrences, retain
   one model ID and mark aliases consistently. Otherwise split the view or use
   a matrix; do not clone the semantic element.
6. **Resolve groups and disconnected parts.** Choose semantic containment or
   presentation grouping explicitly. Pack unrelated components into labeled
   regions without inventing links to make the graph connected.
7. **Preserve anchors in updates.** Keep meaningful row/column order, unaffected
   positions, and boundaries stable where possible. Distinguish a soft ordering
   preference from a hard coordinate pin.

Choose spacing relative to text and routing demand. As an adjustable starting
point, use one consistent grid, gaps wider than an edge-label line, and a larger
gap between bands than between sibling nodes. These are tunable author defaults,
not normative pixel values. Expand a corridor before shrinking text.

Prioritize: semantic invariants and readable text; valid boundaries and no
node/label obstruction; intelligible traces and stable anchors; then fewer
crossings, bends, and wasted area. Do not trade away the first priorities for
a lower generic graph-layout score.

## Route and label

- Route the main path consistently. Give support, return, and long-range edges
  separate attachment points or corridors where the renderer permits it.
- Order connection points to match neighboring destinations. Include arrowhead
  clearance and attach to the actual shape boundary, not a hidden center point.
- Keep every line traceable from source to target. A crossing must not look like
  a join. A shared segment must not imply a semantic junction.
- Preserve relationship direction and Access mode independently of where nodes
  sit. Read Access can point visually toward the accessor; do not swap the
  stored accessor/object endpoints to match the arrowhead.
- Display meaningful custom relationship labels where present. Do not fill
  unlabeled edges with repetitive type names when native notation already
  conveys the type. Keep a legend or inspector for type discovery. Give Flow
  payloads and intentionally weak Association links enough meaning to be useful.
- Place labels on clear segments away from corners, diamonds, arrowheads,
  boundaries, and other labels. Re-route after a label changes size.
- Retain readable type cues and status labels when color is removed. Do not
  overload the same color with domain, lifecycle, and risk meanings.

The [ELK JSON documentation](https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/jsonformat.html)
advises supplying label dimensions; an engine generally does not infer them
from the text. A collision-free node layout can still have
unreadable edge labels.

## Review and deliver

Apply these checks to the actual result, not just the intended coordinates:

| Check | Acceptance evidence |
|---|---|
| Identity and semantics | Same IDs/types/endpoints/access modes for layout-only edits; all deliberate changes listed |
| View completeness | Visible subset answers the question; hidden relationships are not presented as absent in the model |
| Geometry | No unintended node overlap, obscured labels, routes through unrelated nodes, or ambiguous junction-like crossings |
| Containment | Every nest has a known meaning; automatic relationship management did not alter the model unexpectedly |
| Narrative | Reader can follow one normal trace and, where relevant, an exception/feedback trace |
| Presentation | Main claim, state/date, legend, and custom labels remain readable at destination size |
| Tooling | Name the renderer and actual structural, schema, relation, import, and visual checks separately |

If a graph remains dense, select a smaller concern, move a secondary relation
family to a linked view, or use an access/coverage matrix. Preserve the model and
declare the projection. Do not hide arbitrary edges to claim completeness.
There is no universal valid element count or crossing threshold.

Return the editable model/view when supported, a concise layout rationale,
assumptions, the important semantic invariants, and actual validation results.
If no renderer ran, call the output a placement/routing specification and report
visual inspection as unperformed.

## Repair an existing diagram

1. Inventory what is wrong: labels, intersections, false grouping, misleading
   ordering, overly mixed detail, or actual semantic errors.
2. Save the original view and identify anchors used in neighboring views.
3. Prefer local resizing, spacing, attachment changes, and rerouting for local
   issues. Use full relayout when the structure or stakeholder question changed.
4. Compare the semantic model and visible subset, then render before/after at
   the same scale. Inspect the most affected traces.
5. Explain any unavoidable tradeoff; use [corner cases](layout-corner-cases.md)
   instead of forcing an incompatible pattern.
