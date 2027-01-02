# Placement, routing, and review workflow

Use this advisory procedure after selecting the view's question, scope, and axes.
The [14 rendered criteria](../SKILL.md#acceptance-criteria) define layout targets;
they do not establish ArchiMate conformance. For the design-side brief and source
register, see [Design inputs](#design-inputs) only if those aids are needed.

## Scope and invariants

Use this procedure for new diagrams, automatic layout prompts, and repairs of
unreadable views. Formal relationship rules depend on the declared edition.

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

## Inspect and deliver

Apply the [14 checks](../SKILL.md#acceptance-criteria) at destination size.
Confirm the selected subset answers its question; a hidden view edge is not an
absent model assertion. Trace the normal and relevant exception path, verify
that every nest has a known meaning, and compare any automatic nesting effects
against the model snapshot. Report structural, schema, relation, import, and
stakeholder checks separately. If no render ran, deliver a placement/routing
specification and mark visual inspection unperformed.

## Repair an existing diagram

1. Inventory what is wrong: labels, intersections, false grouping, misleading
   ordering, overly mixed detail, or actual semantic errors.
2. Save the original view and identify anchors used in neighboring views.
3. Prefer local resizing, spacing, attachment changes, and rerouting for local
   issues. Use full relayout when the structure or stakeholder question changed.
4. Compare the semantic model and visible subset, then render before/after at
   the same scale. Inspect the most affected traces.
5. Explain any unavoidable tradeoff; use [corner cases](layout-repairs.md)
   instead of forcing an incompatible pattern.

## Insert change around protected geometry

**Input:** add a fraud-check behavior to an accepted order view. The start/end
nodes have hard position pins, the region frame is fixed, and two manually routed
exception paths must remain intact. Existing rows are preferred, not all pinned.

**Plan:** snapshot IDs, memberships, parent coordinate systems, bounds, route
sections, labels, and the renderer. Record the change's authorized semantic delta
separately from geometry. Keep a constraint ledger before generating a proposal:

| Constraint | Treatment |
|---|---|
| Hard node/frame pins | Preserve the agreed coordinates/bounds; account for parent moves |
| Protected manual routes | Preserve waypoints/sections and associated labels; protect necessary endpoints |
| Preferred row/neighborhood | Optimize locally; disclose movement when the preference cannot hold |
| New or explicitly movable content | Place within free space; reroute only the permitted affected edges |

First try local insertion, then local spacing, then permitted route adjustment.
Increasing a canvas or adding a focused detail view may resolve a conflict without
moving pinned objects. A group move can violate a child's absolute pin even when
its local coordinates do not change. A moved endpoint can invalidate a preserved
route; constrain it too, or report the conflict instead of silently rewriting it.

Inspect actual tool capabilities: incremental/from-sketch layout, hard locking,
and route preservation are different features. Never promise them from an engine
name. [yFiles' incremental guidance](https://docs.yworks.com/yfiles-html/dguide/layout-incremental_layout/)
supports reuse of existing geometry, not a universal exact-lock guarantee.

**Acceptance:** compare protected geometry and semantic records with the snapshot;
inspect the intended-size render for new obstructions. List moved occurrences and
changed routes with reasons. If constraints are incompatible, deliver a concrete
alternative and the specific unresolved constraint; necessity is not permission
to move a hard pin. A successful layout call alone does not establish acceptance.

## Deliver for the actual reading conditions

**Example:** An approved view is needed for projection, A4 print, and readers
using a text alternative. Fit overview and indexed detail pages to their real
sizes. Preserve full model names; use defined short labels and an index when
needed. Check grayscale and low-color interpretation without changing model
glyphs or relationship line/arrow conventions. Add visible status text such as
“added”, “retired”, or “unverified”; include legends on relevant pages.

For a complex diagram, provide a short purpose summary and a structured longer
description covering the essential relationships, direction, groups, states,
and uncertainties. A list of element names alone loses the diagram's message.
[W3C's complex-image guidance](https://www.w3.org/WAI/tutorials/images/complex/)
supports short and long descriptions; its
[Use of Color explanation](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
supports visible alternatives to color. These are accessibility sources, not
ArchiMate notation rules or a complete accessibility conformance assessment.

**Acceptance:** the reader can answer the view's question at the intended size
and through the text alternative. Confirm labels, arrowheads, and boundary
crossings remain distinguishable; split content before shrinking it indefinitely.
Record the actual format, dimensions, and inspection performed. If no render or
assistive-technology check ran, report that limit rather than implying it passed.

## Design inputs

If the placement contract is incomplete and the optional design companion is available:
Load skill `dot-local:archimate-design`, then read `assets/layout-brief.md` from its returned base.
For diagram-practice source qualifications, if the same companion is available:
Load skill `dot-local:archimate-design`, then read `references/layout-sources.md` from its returned base.
Otherwise use the supplied question, selected occurrences/relations, declared axes,
protected geometry, and destination size. For a material ambiguity, stop the
affected placement and report the missing decision; do not invent scope.
