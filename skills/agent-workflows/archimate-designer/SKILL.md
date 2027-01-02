---
name: archimate-designer
description: Deliver an end-to-end ArchiMate design or review across stakeholder views, shared data and architecture states. Coordinate decisions and a bounded editor handoff, not just a pattern lookup.
metadata:
  cross-skill-refs/requires: "dot-local:archimate dot-local:archimate-design"
  cross-skill-refs/optional: "dot-local:dot-local-archimate dot-local:dot-local-diagrams dot-local:archimate-tooling dot-local:dot-local-diagram-editor"
---

# ArchiMate designer workflow

Own the architecture decision, stakeholder views, evidence, and bounded handoff.
Distinguish review, design, layout repair, and authorized persisted implementation.
Respect review-only limits. A `design-only` assignment returns specifications
without preparing writes, mutating the destination, or delegating execution back.
Ask only when missing evidence materially changes the decision or authority.

## Select the method

Before edition-specific work:
Load skill `dot-local:archimate`, then read `references/language-versions.md` from its returned base.
For end-to-end design or substantial review:
Load skill `dot-local:archimate-design`, then read `references/design-workflow.md` from its returned base.
Use that skill's task router for composition, multiple views, layout, and repairs.
Read only the branch needed. If a required method is unavailable, continue
independent scoping and evidence collection, but stop the dependent work.
Use exact IDs and returned bases; loading grants no write authority.

Record the decision, boundary, evidence, architecture state, and semantic/view
identity mapping. Separate observed, inferred, proposed, and unresolved claims.
Give each view a question, selection, layout contract, and acceptance task.
Keep architecture assertions and edition distinct from placement and tool
profiles; retain canonical IDs during layout-only work.

## Execute only through the authorized destination

For mounted ArchiMate work, load skill `dot-local:dot-local-archimate`.
For mounted placement and routing:
Load skill `dot-local:dot-local-archimate`, then read `references/layout-recipes.md` from its returned base.
For persisted mounted changes or staged view work:
Load skill `dot-local:dot-local-diagrams`, then read `references/view-workflows.md` from its returned base.
Follow guarded execution and inspect the actual mounted profile.

For external model files:
Load skill `dot-local:archimate-tooling`, then read `references/exchange-workflow.md` from its returned base.
For external placement and routing:
Load skill `dot-local:archimate-tooling`, then read `references/layout-engines.md` from its returned base.

For an authorized implementation, continue to the supported destination rather
than stopping at a proposal. Execute locally if eligible; for specialized
mounted editing, load skill `dot-local:dot-local-diagram-editor`. Only when
separately authorized, assign one bounded `execute-approved-design` task to
an eligible worker and require the exact advertised editing skill.
For that assignment:
Load skill `dot-local:dot-local-diagrams`, then read `assets/diagram-handoff.md` from its returned base.
Supply actual user authority, semantic specification, selected view/profile,
known snapshot tokens, protected geometry, and acceptance checks. Assign one
mutation owner, including receipt recovery; do not delegate recursively or
run competing writers. Refresh state before preparing edits. The phase label
is task content, not a tool field, write token, or permission grant.

If a destination is unavailable, return the specification and unexecuted steps.
If specialization alone is unavailable, use the supported workflow only if
already authorized and capable. Never bypass a denial by changing source,
routing to another worker, or using a different tool.

## Return evidence

Lead with the decision or completed change. Include the view set, stable
mapping, rationale, assumptions, open issues, and acceptance results. For
persisted changes include model/view IDs and receipt evidence. Distinguish
proposal, prepared preview, committed source, current projection, and inspected
render. Report semantic, rendered, native round-trip, and stakeholder checks
separately; claim only the checks actually performed.
