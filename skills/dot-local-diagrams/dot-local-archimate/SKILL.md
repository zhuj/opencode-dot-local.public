---
name: dot-local-archimate
description: Inspect or author mounted ArchiMate views in dot-local MCP. Map code evidence to profile types, select typed layouts and repair routes. Use notation guides for language rules.
metadata:
  cross-skill-refs/requires: "dot-local:archimate dot-local:dot-local-diagrams"
  cross-skill-refs/optional: "dot-local:archimate-diagram-layout dot-local:archimate-design dot-local:archimate-tooling dot-local:togaf-architecture"
---

# ArchiMate with dot-local

Use `dot-local:archimate` for language semantics and `dot-local:dot-local-diagrams` for the common
model workflow. Establish the edition before applying language rules:
Load skill `dot-local:archimate`, then read `references/language-versions.md` from its returned base.

For a current-state diagram from code, start with [source to view](references/source-to-view.md).
For a supplied model, start with the [model checks](#read-and-author-the-model).
Reuse verified facts rather than repeating discovery. For a save, consult the
guarded procedure before applying any operations:
Load skill `dot-local:dot-local-diagrams`, then read `references/changes.md` from its returned base.
If either required skill is unavailable, continue independent evidence work
but stop the affected semantic or model operation.

For canonical ArchiMate source reads, discover `archimate_types` and
`archimate_schema` (or `structree_types` / `structree_schema`). Use the exact
qualified type and `storageId` where needed. `archimate_get` and `archimate_list`
share Structree read options with ArchiMate ownership enforced. A source may
exist without a view occurrence. Use `format:"normalized"` for
`{data, meta, warnings, next}`; `fields` selects object fields, not provenance
or body. Use `includeBody:true` only when needed. Follow list `next` offsets and
inspect warnings and `meta.projection.fields`; a field slice is not a complete
record for replacement, even with a checksum.

Keep the language version and this implementation's supported subset explicit;
generic links and ontology labels do not establish ArchiMate conformance.

Choose only the relevant specialist. If it is absent, limit the work to what the required skills and the mounted model establish.

- For substantial baseline/target design: Load skill `dot-local:archimate-design`, then read `references/design-workflow.md` from its returned base.
- For architecture engagements or governance: Load skill `dot-local:togaf-architecture`, then read `references/governance-and-analysis.md` from its returned base.
- For external model-file exchange: Load skill `dot-local:archimate-tooling`, then read `references/exchange-workflow.md` from its returned base.

## Design and arrange a view

For placement, route repair or visual review:
Load skill `dot-local:archimate-diagram-layout`, then read `references/geometry-workflow.md` from its returned base.
Check its 14 criteria on the rendered view. A plan or geometry report alone
does not verify labels, clearances or the meaning of a frame. If this companion
is unavailable, stop the affected layout or visual review; continue authorized
canonical reads and other model operations that require no geometry decision.

For complex routing and collisions:
Load skill `dot-local:archimate-diagram-layout`, then read `references/layout-repairs.md` from its returned base.

Decide what each axis means before choosing geometry. For implemented behavior
select one of the patterns below. For host-specific typed layout, protected
geometry or routing exceptions, use the relevant [layout recipe](references/layout-recipes.md).
A design pattern is not a planner ID. Preserve stored relationship directions.

When the design companion is available, select only the relevant branch:

- For event, service, data-access or storage views: Load skill `dot-local:archimate-design`, then read `references/implementation-views.md` from its returned base.
- For other process, allocation, cooperation or deployment compositions: Load skill `dot-local:archimate-design`, then read `references/layout-patterns.md` from its returned base.
- To coordinate overview/detail views, dense access coverage, or migration states: Load skill `dot-local:archimate-design`, then read `references/advanced-layout-scenarios.md` from its returned base.

If that optional companion is absent, use the local recipe and the mounted
model's established conventions. Report missing design guidance; do not invent
edition-specific relationships or unsupported layout controls.

## Read and author the model

1. Record the question, boundary, architecture state, evidence and edition. The observed `archimate4@4.0.0` pin identifies a local subset, not normative coverage or external round-trip support. Never reinterpret a 3.2 model or change its pin silently.
2. Follow the short path in `dot-local:dot-local-diagrams`. A model with a Universal base can include ArchiMate. Inspect the mounted composition and exact `systemId` and `localTypeId` before choosing a view, entity or relationship type. `diagram_get_schema_view` can explain vocabulary but does not prove a particular instance edge is legal.
3. Read important relations as source → verb → target. Check direction and required payload with `diagram_get_relationship_options`; verify semantic claims using the selected ArchiMate edition and actual evidence. Do not substitute Association for a rejected dependency or infer runtime data exchange from Serving. Separate observed links, reasoned impact, and gaps.
4. Reuse verified semantic IDs, even when absent from the current view. Use the
   common guarded workflow for authorized model/view changes. For an authored
   ArchiMate source field, use the qualified owner route (such as `archimate_patch`)
   with the observed source checksum. The mounted authored writer does not
   establish readiness or authority for a linked native record. Use that record's
   native owner and guards. Report unsupported concepts instead of silently
   weakening the design.

For traceability to native project intent or decisions, read the relevant typed
source with its native tool and cite its stable ID and path. Use `archimate_relations`
for relations around an ArchiMate-owned object or `objects_relations` for authored
native relations where available; neither is an ArchiMate derivation engine.
Report language edition, local profile pin, view IDs, evidence versus interpretation,
and the exact validation performed. A green preview or validator is not
architecture approval or formal conformance.
