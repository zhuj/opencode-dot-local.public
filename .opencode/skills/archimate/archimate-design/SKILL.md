---
name: archimate-design
description: Design ArchiMate models and readable stakeholder views. Use for event-service-data access, process-data-component layouts, service realization, application cooperation, shared data, deployment, motivation and roadmaps. Handle routing, nesting, protected geometry and accessible output, preserve relationship semantics and compare baseline, transition and target architectures with explicit language versions.
metadata:
  cross-skill-refs/requires: "archimate archimate-diagram-layout"
  cross-skill-refs/optional: "archimate-tooling"
---

# ArchiMate design

Produce a model that answers a decision, with evidence and a useful view set. Treat the workflows and scenarios here as advisory practice. Use the core skill as the owner of language semantics and version rules.

## Load the required semantic foundation

Before applying language rules, establish the edition once. Reuse the checked
semantic references while the edition and evidence remain current.
Load skill `archimate`, then read `references/language-versions.md` from its returned base.

For selecting concepts:
Load skill `archimate`, then read `references/element-selection.md` from its returned base.

For choosing or validating relationships:
Load skill `archimate`, then read `references/relationship-semantics.md` from its returned base.

If this required dependency is unavailable, continue independent scoping and evidence collection. Report the missing dependency before making edition-specific semantic claims. Do not reconstruct its content from memory or search alternative paths to bypass a denied load.

## Select references by task

| Task | Read |
|---|---|
| Frame and carry out a design | [Design workflow](references/design-workflow.md) |
| Choose a bounded architecture use case | [Scenario catalog](references/scenarios.md) |
| Select audiences, questions, diagrams, or layout | [Viewpoints and layout](references/viewpoints-layout.md) |
| Draw or repair a diagram; choose axes, ranks, bands, and routes | [Layout workflow](references/layout-workflow.md) |
| Show outcomes, services, readers/writers, components or storage ownership | [Implementation views](references/implementation-views.md) |
| Choose another composition for a particular question | [Layout patterns](references/layout-patterns.md) |
| Resolve cycles, shared data, nesting, dense edges, or label collisions | [Layout corner cases](references/layout-corner-cases.md) |
| Coordinate view sets, dense matrices/details, failure boundaries, migrations, or incremental layout | [Advanced layout scenarios](references/advanced-layout-scenarios.md) |
| Draw process–data–component bands or columns from the same model | [Layered layout example](references/layered-layout-example.md) |
| Check diagram examples, source editions, and layout evidence | [Layout sources](references/layout-sources.md) |
| Reuse a small typed modeling pattern | [Patterns](references/patterns.md) |
| Follow a complete design and version comparison | [Worked example](references/worked-example.md) |
| Check external guidance and its authority | [Sources](references/sources.md) |

Start documents from the [model brief](assets/model-brief.md), [viewpoint contract](assets/viewpoint-contract.md), or [alternative assessment](assets/alternative-assessment.md) when they reduce setup work. Fill relevant fields; remove unused placeholders.

For multiple related views, use the [view-set plan](assets/view-set-plan.md).
Record each question, shared semantic identity, per-view occurrence mapping,
coverage, state, and acceptance task. Keep cross-view recognition anchors,
ordering preferences, and hard geometry pins distinct. Use a coverage matrix
plus focused views when a single diagram cannot carry the required relationships.

## Draw with an explicit layout contract

For diagram creation, layout or review, load skill `archimate-diagram-layout`.
Use its access inventory before placement and its 14 criteria on the final image.

For one small view, state the question, axes, chosen pattern and semantic
invariants before placing anything. Choose **one** relevant implementation or
layout pattern. For a substantial view, a repair or interacting constraints,
use the [layout workflow](references/layout-workflow.md) and the
[layout brief](assets/layout-brief.md) as needed.

1. Separate the semantic model, the selected view occurrences, and geometry.
2. Declare what each axis means. Left-to-right can mean process progression or
   process / information / component columns; these are different layouts.
3. Select the narrative relationships used for ordering. Keep Assignment,
   Serving, Realization, and Access directions independent of reading direction.
4. Size labels and nodes, place bands/groups, then route edges. Preserve model
   IDs, relationship types, endpoints, access modes, and meaningful custom labels.
5. Inspect the rendered result at its intended size. Resolve corner cases or
   split the view; report semantic checks separately from visual checks.

Layout recipes and spacing suggestions are authoring conventions, not ArchiMate
requirements. A visually layered v4 view does not restore the old language
layers: use the declared domain/type vocabulary and verified endpoint rules.
Do not manufacture services, ownership, junctions, or semantic containment to
make a layout fit. A layout-only request does not authorize those model changes.

For engine-specific constraints, if the optional tooling skill is available:
Load skill `archimate-tooling`, then read `references/layout-engines.md` from its returned base.
Otherwise deliver a tool-neutral placement/routing specification and state which
rendering or engine behavior remains untested.

## Execute the design

1. State the decision, decision owner, stakeholder concerns, boundary, time horizon, and architecture state. Derive useful defaults from available context; ask only when missing information changes the decision materially.
2. Establish the language, tool, schema, and notation profile independently. Preserve the existing model's version unless migration is part of the task.
3. Build an evidence-backed inventory. Give entities stable identifiers and definitions; distinguish observed, inferred, proposed, and unresolved claims.
4. Write the important relationships as sentences before selecting types or drawing. Record intended meaning, endpoints, direction, architecture state, and evidence.
5. Develop credible alternatives against the same criteria. Preserve requirement strength and show unknowns rather than inventing scores.
6. Create focused views using the layout contract, then walk through normal operation, failure, change, and relevant authority boundaries. Link specialist detail when enterprise abstraction is insufficient.
7. Deliver the recommendation, model, rationale, assumptions, unresolved issues, acceptance scenarios, and maintenance owner.

## Make v4 design substantive

Begin with needed behavior, then allocate performance to people, software, and other resources. Keep responsibility, permissions, and accountability explicit. Preserve distinct behaviors when outcomes or authority differ; merge historical duplicates only with evidence.

Use an allocation table and semantic statements while exact formal edges remain unverified. Label them conceptual proposals. Do not silently switch to older vocabulary, fabricate multiplicity fields, or replace unknown relationships with Association.

## Preserve honest validation boundaries

Separate model integrity, schema validation, tool import/export, language-rule checking, and stakeholder acceptance. Record which checks actually ran. A correct-looking diagram does not demonstrate implementation, resilience, lineage, or control effectiveness.

For native-file validation and rendering, when available:
Load skill `archimate-tooling`, then read `references/validation.md` from its returned base.

This dependency is optional. If unavailable, deliver the semantic inventory and view specification with the target-format limitation stated. Do not describe a walkthrough as an executed import or a generic diagram as a conformant native model.

Vendor patterns are candidate conventions. Declare extensions and simplifications explicitly; do not turn a flat capability policy, vendor responsibility relation, or provider/consumer shortcut into a universal language rule.
