# Repair difficult ArchiMate geometry

These are advisory repair patterns checked on 2026-12-05. Start with the
[placement workflow](geometry-workflow.md) and the view's existing contract.
Use the [layout criteria](../SKILL.md#acceptance-criteria) to inspect the result.

## Repair by symptom

| Symptom | Drawing repair | Meaning to preserve or verify |
|---|---|---|
| Process/data/component columns look like a pipeline | Label the x-axis as categories; route Assignment around the data column | Data is passive information, not an execution stage |
| Every edge is forced left-to-right | Rank only the selected narrative; use cross-band routes for support | Serving/Assignment/Realization direction is independent of reading order |
| Data blocks performer-to-process edges | Move the data band outside the assignment corridor or reserve a clear passage | Do not replace performer Assignment with a chain through data |
| One shared service has many consumers | Give it clear ports/corridors, split focused views, or use supported repeated occurrences | One shared semantic entity, unless distinct instances actually exist |
| Many-to-many data access fills the page | Escalate for an access matrix or slice by consumer/data domain | Preserve read/write modes and distinguish unknown from absent assertion |
| Two directions between the same pair overlap | Use distinct offsets and meaningful labels; separate the return route | Do not collapse request and response into one unsupported bidirectional relation |
| Long feedback edge crosses every stage | Use an outer return corridor with an identifiable entry/exit | Keep direction, cause/payload, and the actual endpoints |
| A disconnected node looks forgotten | Separate it visually as unresolved/in scope; omit it only if the view contract permits and records it | Never invent a relationship to make the graph connected |
| A long custom label collides with a node | Wrap or move the label, enlarge spacing, or use a referenced note | Retain the supplied meaning and its association with the correct edge |
| Nested content has too many levels | Expand one level into a detail view and retain a navigable overview | Preserve identities and true decomposition/assignment relationships |
| Same-name boxes appear identical | Show an appropriate qualifier or identifier | Matching names do not prove matching identity |
| One edge spans different architecture states | Separate panels or explicitly label the transition assertion | Avoid presenting baseline and target facts as simultaneous |
| A diagram is sparse but confusing | Revisit the question, axes, and selected relations before tightening spacing | Compactness does not compensate for an unclear claim |
| Layout changes unexpectedly add/remove relations | Inspect nesting/automatic relationship settings and compare inventories | Geometry changes must not silently mutate the semantic model |

## Branching, feedback, and crossings

Treat junctions as existing model assertions, not routing waypoints: never add
one to collect drawn lines or infer exclusive choice from lanes.

For a branch in the main story, place alternatives on neighboring rows and put
the reconvergence after them in the declared reading direction. Label actual
guards or conditions when supplied. Do not imply an exclusive choice merely
because two branches are drawn apart; validate the intended connector meaning.

For feedback, preserve the forward story and route the return around it. If many
cycles remain, separate the normal path, exception handling, and dependency views.
A cycle is not automatically a semantic defect: first determine whether it means
retry, mutual provision, iterative behavior, or a mistaken assertion.

At crossings, make independent paths distinguishable through spacing, a clear
orthogonal crossing, or supported line hops. Do not place an accidental dot or
merge arrowheads. When sharing a corridor, keep endpoints, labels, and relationship
identities independently traceable. If this cannot be done, separate the routes.
[Wierda's 3.2 overview rendering notes](https://ea.rna.nl/archimate/free-archimate-overview-pdf/)
illustrate explicit crossing treatment and attachment to actual shape outlines.

For example, validation triggers credit assessment and stock reservation, with
an existing rework edge back to validation. Put the peers in neighboring lanes
and the rework edge in a return corridor. Trace each original edge. Side-by-side
placement does not establish a dispatch barrier, and the return corridor does
not change which behavior triggers rework.

## Nesting and boundary changes

Keep the real relationship in the model when nesting replaces its visible edge.
If several relationships could explain the same containment, show the important
edge explicitly or add a clear convention; do not leave the reader to guess.
Reserve a title/header area and enough padding for child labels, routes, and ports.

Check tool behavior before automatic reparenting. Archi's Automatic Relationship
Management can create and hide qualifying parent/child relations; the same gesture
can therefore affect both geometry and meaning. Compare the semantic inventory
before and after using a nesting operation. See the
[Archi guide's nested parent/child relationship section](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf).

Lay out inner contents before sizing parent frames. Keep route crossings and
continuations visible at actual boundaries. Do not tuck a shared dependency inside
a frame merely to shorten edges. Keep presentation frames visually distinct from
semantic containment, as declared by the view contract.

## Repeated occurrences

When one entity needs several appearances, use separate visual occurrence IDs
pointing to the same model element ID, only if the tool/format supports this.
Do not copy the model element, fabricate a second owner, or merge distinct instances.
[Archi's own occurrence documentation](https://github.com/archimatetool/archi/wiki/Selecting%2C-Copying%2C-Duplicating-and-Merging)
confirms that its model elements can appear repeatedly even in one view; other
tools and export paths require their own verification.

Keep the concept's name/type consistent. Identify repeated appearances through
an occurrence annotation or legend so readers do not count them as extra systems.
Connections must point to the intended visual occurrence while retaining the
correct underlying relationship ID and semantic endpoints.

If occurrence reuse is unsupported or export behavior is unknown, split the view
or use a labeled reference to another view. Do not invent a clone-and-link encoding.
Repeated occurrences improve local readability but can conceal global coupling;
keep an overview or matrix that makes shared dependencies visible.

## Labels, ports, and access notation

Preserve user-supplied custom edge labels. Prefer payloads, conditions, or domain
meaning when a label is useful; do not fill blank labels with the relationship
type merely to populate the canvas. The notation and legend communicate type.
Place each label beside a clear segment of its own edge, away from endpoints,
junctions, crossings, and unrelated labels. If a label is shortened for display,
keep the full meaning available and make the abbreviation unambiguous.

Record stored source/target separately from visual markers. In particular, read
Access can show its arrowhead toward the accessing element although the stored
relationship runs from accessor to passive element. Preserve read/write properties
and serialization. Never reverse the stored endpoints to make the picture agree
with a generic graph library's arrow convention.

Use meaningful attachment sides and separate congested approaches, while allowing
the route to bend. Attach to the real shape boundary when supported. Keep icons,
name text, relation endpoints, diamonds, and arrowheads visible. Do not move a
diamond to the other end as a cosmetic change.

When labels remain crowded, enlarge the corridor or separate views before
shrinking text. Inspect the intended output size, including its legend and status.
Do not rely on hover-only details for a static export that must stand alone.

## Dense views and competing constraints

Prefer this repair order:

1. Remove irrelevant appearances from the view, documenting consequential omissions.
2. Reorder within fixed bands and preserve stable anchors for the reader.
3. Move support/data groups, allocate corridors, and space labels.
4. Use justified nesting or supported same-ID occurrences.
5. Split by concern/state/scale, or choose a table/matrix representation.

Use the [protected-geometry procedure](geometry-workflow.md#insert-change-around-protected-geometry)
when constraints conflict; route around hard pins rather than silently moving them.

Do not turn presentation budgets into language rules. The
[ArchiMate community introduction](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/)
offers bounded-view and readability advice, but its suggested counts are not
conformance limits. Judge actual label legibility and whether the stated question
can be answered, rather than a universal node-count threshold.

## Acceptance scenarios

| Scenario | Expected result | Reject the result if |
|---|---|---|
| Same inventory drawn as bands and as category columns | Same assertions, new geometry; both axis meanings declared | Column order becomes a fabricated flow |
| One data object is read by several steps | Shared identity and correct Access modes remain visible | Read markers cause reversed stored endpoints |
| One shared service needs multiple appearances | Supported same-ID occurrences, or separate linked views | More semantic services appear merely for layout |
| A nested interface is compacted | Its intended relationship remains recoverable | Nesting silently adds another relation or hides ambiguity |
| An exception returns to an earlier process | Return route and actual direction remain identifiable | The edge is removed or reversed to break a cycle |
| Custom edge labels are long | Labels are legible, attached to the correct edges, and retain meaning | Labels are overwritten with generic type names |

Report semantic checks, file/schema checks, tool round trips, and visual inspection
separately. A parseable file does not establish readable geometry; an attractive
render does not establish relationship validity or stakeholder acceptance.
