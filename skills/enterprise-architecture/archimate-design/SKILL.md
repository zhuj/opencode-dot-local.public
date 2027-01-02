---
name: archimate-design
description: Choose ArchiMate modeling patterns, viewpoints and layout contracts for service, data, application or deployment designs. For complete design delivery and handoff use archimate-designer.
metadata:
  cross-skill-refs/requires: "dot-local:archimate dot-local:archimate-diagram-layout"
  cross-skill-refs/optional: "dot-local:archimate-tooling"
---

# ArchiMate design

Produce a model that answers a decision, with evidence and a useful view set. Treat the workflows and scenarios here as advisory practice. Use the core skill as the owner of language semantics and version rules.

## Load the required semantic foundation

Before applying language rules, establish the edition once. Reuse the checked
semantic references while the edition and evidence remain current.
Load skill `dot-local:archimate`, then read `references/language-versions.md` from its returned base.

For selecting concepts:
Load skill `dot-local:archimate`, then read `references/element-selection.md` from its returned base.

For choosing or validating relationships:
Load skill `dot-local:archimate`, then read `references/relationship-semantics.md` from its returned base.

If this required dependency is unavailable, continue independent scoping and evidence collection. Report the missing dependency before making edition-specific semantic claims. Do not reconstruct its content from memory or search alternative paths to bypass a denied load.

## Select references by task

| Task | Read |
|---|---|
| Frame and carry out a design | [Design workflow](references/design-workflow.md) |
| Choose a bounded architecture use case | [Scenario catalog](references/scenarios.md) |
| Select audiences, questions, diagrams, or layout | [Viewpoints and layout](references/viewpoints-layout.md) |
| Choose axes and brief a drawing or repair | [Layout workflow](references/layout-workflow.md) |
| Show outcomes, services, readers/writers, components or storage ownership | [Implementation views](references/implementation-views.md) |
| Choose another composition for a particular question | [Layout patterns](references/layout-patterns.md) |
| Resolve design decisions behind difficult layouts | [Layout corner cases](references/layout-corner-cases.md) |
| Coordinate view sets, dense matrices/details, failure boundaries, or migrations | [Advanced layout scenarios](references/advanced-layout-scenarios.md) |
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

For a diagram, first choose one implementation or layout pattern and record
its stakeholder question, axes, and semantic invariants. For a substantial
view or a repair, use the [design-side brief](references/layout-workflow.md)
and its [layout template](assets/layout-brief.md).

For placement, routing and rendered review:
Load skill `dot-local:archimate-diagram-layout`, then read `references/geometry-workflow.md` from its returned base.
Use its access inventory and 14 criteria. If this required companion is
unavailable, stop affected drawing, repair or visual verification; continue
independent architecture and view-set specification. Layout is not migration
or authorization to change model relationships.

For engine-specific constraints, if the optional tooling skill is available:
Load skill `dot-local:archimate-tooling`, then read `references/layout-engines.md` from its returned base.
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
Load skill `dot-local:archimate-tooling`, then read `references/validation.md` from its returned base.

This dependency is optional. If unavailable, deliver the semantic inventory and view specification with the target-format limitation stated. Do not describe a walkthrough as an executed import or a generic diagram as a conformant native model.

Vendor patterns are candidate conventions. Declare extensions and simplifications explicitly; do not turn a flat capability policy, vendor responsibility relation, or provider/consumer shortcut into a universal language rule.
