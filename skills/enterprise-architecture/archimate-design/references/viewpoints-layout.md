# Viewpoint selection and layout

Use this original presentation guide with the core skill's edition-specific semantics. A viewpoint is a specification for selecting and presenting information to address concerns; a view is a concrete result. Document the question first, then choose a representation. The public community introduction emphasizes stakeholder communication and view selection, while remaining non-normative teaching material. [COMMUNITY-101 in sources.md]

## Define a viewpoint contract

Record name, stakeholder, concern, decision, scope, architecture state, eligible concepts, relationship meanings, abstraction, conventions, evidence threshold, and completion condition. Include what a reader should be able to answer after inspecting the view.

“Application landscape” is insufficient. “Which applications would need coordinated changes if customer identity moved to a new authority?” is testable. Its completion condition is that all known consumers and ownership uncertainties are visible.

Use a named standard example viewpoint only when its definition is known for the selected edition. Otherwise label a custom viewpoint and specify it. Do not claim that a diagram conforms to a standard viewpoint based on its title alone.

## Match the question to a representation

| Question | Useful representation | Information to expose |
|---|---|---|
| Why invest? | Motivation summary and capability assessment | Concern, desired result, options, evidence |
| What can we do? | Capability map and value-stage matrix | Ability, scope, ownership, assessment scale |
| Who does what? | Responsibility/behavior view and allocation table | Participants, performed behavior, authority |
| What supports this service? | Service realization and dependency view | Exposed behavior, realization, consumers |
| What changes if X changes? | Focused dependency slice | Starting element, relevant edge semantics, affected scope |
| What information is used? | Information structure and access matrix | Business meaning, representations, readers/writers |
| Where does it execute? | Deployment view | Artifacts, runtime environment, operational context |
| How do we get there? | State comparison and migration dependencies | Baseline, target, intermediate availability, exit criteria |

These are practical view purposes, not a complete catalog of official v4 viewpoints.

## Build a view journey

Start with the decision and boundary. Follow with the smallest explanatory model, then show the supporting detail required by reviewers. Reuse a few anchor entities across views so readers can orient themselves. Link identifiers instead of copying disconnected shapes.

A useful sequence is an overview, a dependency or information view, and a state/decision comparison. Avoid an obligatory fixed sequence: a data-stewardship decision may begin with information meaning, while an outage review may begin with a failed service.

Explain each view with two or three sentences: what it asserts, what decision it supports, and what remains uncertain. A reader should not need to learn every available concept before interpreting the view.

## Layout rules

For an actual drawing or re-layout, use the [layout workflow](layout-workflow.md),
select a [layout pattern](layout-patterns.md), and consult
[corner cases](layout-corner-cases.md) only when relevant. The
[layered example](layered-layout-example.md) demonstrates two interpretations of
left-to-right using the same model. These are advisory presentation recipes;
[the dated evidence register](layout-sources.md) identifies their source scope.

Arrange elements to support the chosen reading order and keep that order stable across related views. Group by domain, responsibility, locality, or state only when the grouping helps answer the question. State the convention in the legend; spatial placement alone is not a language relationship.

Keep actual endpoint direction visible when routing edges. Prefer clear labels and orthogonal or simple curves over decorative layouts. Avoid routing that makes unrelated edges look connected. Do not use an arrow's physical direction on the page to redefine its semantic direction.

Minimize crossings and long detours. Separate tightly connected subgraphs, then expose their interfaces. If the view becomes difficult to read, split by concern or zoom level before shrinking labels. Use a relation matrix when dense many-to-many mappings are the essential result.

Use containment only with an explicit convention. Visual nesting can represent a relationship in some contexts; it can also be presentation grouping. Preserve the underlying relationship and do not ask readers to guess which meaning applies.

Specify both axes. In a process-support view, x can mean progress and y can mean
behavior / information / performer bands. In a traceability view, x can instead
mean process / data / component categories; horizontal position then says
nothing about execution order. A global left-to-right graph setting does not
create both axes or make every semantic arrow point right.

## Labels, color, and uncertainty

Use short noun phrases for structure, verb phrases for activities, and outcome-oriented descriptions for externally offered behavior where helpful. Prefer domain vocabulary understood by the audience. Keep formal type and instance label distinguishable.

Treat colors as documented presentation metadata. Domain colors, lifecycle colors, and risk heatmaps cannot share the same meaning simultaneously without a clear scheme. Provide text or shape cues so meaning survives grayscale printing and color-vision differences.

Show proposed, inferred, and confirmed information through explicit status labels or a separate evidence column. An unavailable measurement is not zero. An unknown dependency is not an absent dependency. Keep uncertainty visible in the decision summary as well as the detailed model.

## Readability review

Ask a reader to state the view's main claim and follow one critical trace without assistance. Check that the title names a purpose, the state/date is visible, labels are legible, every unfamiliar symbol has a legend, and no unrelated details distract from the concern.

Then ask an expert to read the important relationships as sentences. A view that looks clean but encodes the wrong assertion needs semantic correction. Keep aesthetic review, semantic review, and stakeholder acceptance as separate judgments.
