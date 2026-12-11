# ArchiMate layout corner cases

Checked: 2026-12-05. Apply these original advisory repairs after selecting a
[layout pattern](layout-patterns.md). Follow [the workflow](layout-workflow.md)
and preserve the semantic inventory used by [the worked example](layered-layout-example.md).
Use [the source register](layout-sources.md) for source and edition qualifications.

## Contents

- [Preserve meaning while improving geometry](#preserve-meaning-while-improving-geometry)
- [Repair by symptom](#repair-by-symptom)
- [Branching, junctions, feedback, and crossings](#branching-junctions-feedback-and-crossings)
- [Nesting and boundary changes](#nesting-and-boundary-changes)
- [Shared entities and repeated occurrences](#shared-entities-and-repeated-occurrences)
- [Labels, ports, and access notation](#labels-ports-and-access-notation)
- [Dense views and competing constraints](#dense-views-and-competing-constraints)
- [State, scale, and edition mismatches](#state-scale-and-edition-mismatches)
- [Acceptance scenarios](#acceptance-scenarios)

## Preserve meaning while improving geometry

Keep these invariants unless a semantic change is separately justified:

- Model IDs, concept types, relationship IDs, source/target, and attributes.
- Confirmed versus inferred/proposed status, architecture state, and evidence.
- The distinction between a model element and one visual occurrence of it.
- The distinction between an omitted view edge and a deleted model relationship.

Treat readable labels, unobstructed nodes, and distinguishable relationships as
view acceptance criteria. Treat shorter edges, fewer bends, symmetry, compactness,
and fewer crossings as tradeoffs. Do not repair a collision by changing a relation
to Association, reversing an endpoint, inventing a mediator, or dropping evidence.

## Repair by symptom

| Symptom | Drawing repair | Meaning to preserve or verify |
|---|---|---|
| Process/data/component columns look like a pipeline | Label the x-axis as categories; route Assignment around the data column | Data is passive information, not an execution stage |
| Every edge is forced left-to-right | Rank only the selected narrative; use cross-band routes for support | Serving/Assignment/Realization direction is independent of reading order |
| Data blocks performer-to-process edges | Move the data band outside the assignment corridor or reserve a clear passage | Do not replace performer Assignment with a chain through data |
| One shared service has many consumers | Give it clear ports/corridors, split focused views, or use supported repeated occurrences | One shared semantic entity, unless distinct instances actually exist |
| Many-to-many data access fills the page | Use an access matrix or slice by consumer/data domain | Preserve read/write modes and distinguish unknown from absent assertion |
| Two directions between the same pair overlap | Use distinct offsets and meaningful labels; separate the return route | Do not collapse request and response into one unsupported bidirectional relation |
| Long feedback edge crosses every stage | Use an outer return corridor with an identifiable entry/exit | Keep direction, cause/payload, and the actual endpoints |
| A disconnected node looks forgotten | Move it to an explicit unresolved/in-scope area or omit it with a recorded reason | Never invent a relationship to make the graph connected |
| A long custom label collides with a node | Wrap or move the label, enlarge spacing, or use a referenced note | Retain the supplied meaning and its association with the correct edge |
| Nested content has too many levels | Expand one level into a detail view and retain a navigable overview | Preserve identities and true decomposition/assignment relationships |
| Same-name boxes appear identical | Show an appropriate qualifier or identifier | Matching names do not prove matching identity |
| One edge spans different architecture states | Separate panels or explicitly label the transition assertion | Avoid presenting baseline and target facts as simultaneous |
| A diagram is sparse but confusing | Revisit the question, axes, and selected relations before tightening spacing | Compactness does not compensate for an unclear claim |
| Layout changes unexpectedly add/remove relations | Inspect nesting/automatic relationship settings and compare inventories | Geometry changes must not silently mutate the semantic model |

## Branching, junctions, feedback, and crossings

Use an ArchiMate Junction only when the intended AND/OR participation semantics
apply. Preserve one relationship kind through the connector and check the target
edition's additional restrictions, including endpoint admissibility. Do not use a
Junction as a layout waypoint, a generic bus, a way around an invalid relationship,
or a substitute for detailed BPMN execution semantics.
[Archi's own guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf)
describes same-kind relationships and AND/OR junctions; its tool behavior is not a
complete, edition-independent language validator.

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

## Nesting and boundary changes

Before moving a child into a container, decide whether the result expresses:

1. A semantic relationship represented by nesting under a documented convention.
2. A view-only visual group with no added model relationship.
3. A custom presentation convention whose meaning is explained in the legend.

Keep the real relationship in the model when nesting replaces its visible edge.
If several relationships could explain the same containment, show the important
edge explicitly or add a clear convention; do not leave the reader to guess.
Reserve a title/header area and enough padding for child labels, routes, and ports.

Check tool behavior before automatic reparenting. Archi's Automatic Relationship
Management can create and hide qualifying parent/child relations; the same gesture
can therefore affect both geometry and meaning. Compare the semantic inventory
before and after using a nesting operation. See the
[Archi guide's nested parent/child relationship section](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf).

Do not treat a process drawn around an application as proof that the application
is its compositional part. Do not treat a region, swimlane, network zone, or
environment box as a standard semantic relation unless the model and convention
actually establish one. For custom nesting, retain explicit edges for analysis.

## Shared entities and repeated occurrences

First decide whether the repeated thing is one entity or several: a shared
service, an independently deployed instance, a distinct data representation, and
an alternative target design are different cases. Resolve this from meaning and
evidence, not labels or desired symmetry.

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

When a diagram is unreadable, ask whether the density is essential to the question.
If every application/data pairing matters, a matrix may be the main deliverable.
If one trace matters, show it with selected context and link the full inventory.
If two audiences need different abstractions, give them two views of the same model.

Prefer this repair order:

1. Remove irrelevant appearances from the view, documenting consequential omissions.
2. Reorder within fixed bands and preserve stable anchors for the reader.
3. Move support/data groups, allocate corridors, and space labels.
4. Use justified nesting or supported same-ID occurrences.
5. Split by concern/state/scale, or choose a table/matrix representation.

Preserve user-pinned positions unless their movement is authorized by the task.
Optimize around them first; necessity alone does not permit moving a pin.
When no layout satisfies all supplied
constraints, state the conflict and offer the smallest concrete relaxation; do not
silently rewrite the model or ignore the requested orientation.

Do not turn presentation budgets into language rules. The
[ArchiMate community introduction](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/)
offers bounded-view and readability advice, but its suggested counts are not
conformance limits. Judge actual label legibility and whether the stated question
can be answered, rather than a universal node-count threshold.

## State, scale, and edition mismatches

Keep architecture state explicit. Preserve stable positions in baseline/target
comparisons where identity is unchanged; use an identity mapping when an element
splits or merges. Record planned, observed, and retired status with text as well
as color. A visually aligned replacement is not necessarily the same model entity.

Keep abstraction deliberate. A portfolio component beside a source-code function
or runtime pod can confuse readers unless the view explains the refinement and
scope. Use an overview/detail pair when their information needs differ.

Use the language declared by the model. Version 4 domains and common behavior
types are not a license to retag a 3.2 palette or reuse its relationship matrix.
Treat geometric bands as view conventions in either version. If exact v4 edges
are unverified, preserve typed candidates and relationship statements with that
limit stated; do not invent edges or downgrade every unknown to Association.

## Acceptance scenarios

| Scenario | Expected result | Reject the result if |
|---|---|---|
| Same inventory drawn as bands and as category columns | Same assertions, new geometry; both axis meanings declared | Column order becomes a fabricated flow |
| One data object is read by several steps | Shared identity and correct Access modes remain visible | Read markers cause reversed stored endpoints |
| One shared service needs multiple appearances | Supported same-ID occurrences, or separate linked views | More semantic services appear merely for layout |
| A nested interface is compacted | Its intended relationship remains recoverable | Nesting silently adds another relation or hides ambiguity |
| An exception returns to an earlier process | Return route and actual direction remain identifiable | The edge is removed or reversed to break a cycle |
| Many-to-many coverage becomes a matrix | IDs, access modes, omissions, and unknowns remain explicit | Blank cells are described as verified absence |
| Custom edge labels are long | Labels are legible, attached to the correct edges, and retain meaning | Labels are overwritten with generic type names |
| A 3.2 example is requested in v4 | Vocabulary and relationship rules are assessed separately | The old file is merely relabeled as conformant v4 |

Report semantic checks, file/schema checks, tool round trips, and visual inspection
separately. A parseable file does not establish readable geometry; an attractive
render does not establish relationship validity or stakeholder acceptance.
