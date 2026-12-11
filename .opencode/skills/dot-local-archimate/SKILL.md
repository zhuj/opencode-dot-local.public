---
name: dot-local-archimate
description: Use the ArchiMate, ArchiMate Design, and TOGAF skills with dot-local MCP to inspect, review, author, or lay out ArchiMate models and stakeholder views. Use for process-data-component diagrams, typed layout selection, allocation layers, routing, or layout repair when the model or evidence lives in dot-local; use ArchiMate Tooling for external model-file exchange.
metadata:
  cross-skill-refs/requires: "archimate dot-local-diagrams"
  cross-skill-refs/optional: "archimate-design archimate-tooling togaf-architecture"
---

# ArchiMate with dot-local

Load skill `archimate`, then read `references/language-versions.md` from its returned base. Use its relationship and element guidance as needed. Load `dot-local-diagrams` for the read, preview, apply and receipt workflow. When authoring or placing model objects:

Load skill `dot-local-diagrams`, then read `references/recipes.md` from its returned base.

For canonical source reads and edits, discover `structree_types` /
`structree_schema`, or advertised `archimate_*` aliases, and use the exact
qualified type and source checksum. A source may exist without a view occurrence.
Keep the language version and this implementation's supported subset explicit;
generic links and ontology labels do not establish ArchiMate conformance.

Choose only the relevant specialist. If it is absent, limit the work to what the required skills and the mounted model establish.

- For substantial baseline/target design: Load skill `archimate-design`, then read `references/design-workflow.md` from its returned base.
- For architecture engagements or governance: Load skill `togaf-architecture`, then read `references/governance-and-analysis.md` from its returned base.
- For external model-file exchange: Load skill `archimate-tooling`, then read `references/exchange-workflow.md` from its returned base.

## Design and arrange a view

For every layout task, read [layout recipes](references/layout-recipes.md).
Choose the stakeholder question, visible relationships, reading order, and row
meaning before selecting an algorithm. Use the host's discovered typed layouts;
generic left-to-right direction alone does not create process, information, and
component bands. Preserve model identities and relationship directions while
changing occurrence geometry.

When the design companion is available:

- To prepare the layout contract and review sequence: Load skill `archimate-design`, then read `references/layout-workflow.md` from its returned base.
- To select a process, allocation, cooperation, deployment, or other view pattern: Load skill `archimate-design`, then read `references/layout-patterns.md` from its returned base.
- To handle cycles, many-to-many mappings, shared data, nesting, or ambiguous routing: Load skill `archimate-design`, then read `references/layout-corner-cases.md` from its returned base.
- To coordinate overview/detail views, dense access coverage, migration states, or protected geometry: Load skill `archimate-design`, then read `references/advanced-layout-scenarios.md` from its returned base.

If that optional companion is absent, use the local recipe and the mounted
model's established conventions. Report missing design guidance; do not invent
edition-specific relationships or unsupported layout controls.

## Read and author the model

1. Record the stakeholder question, boundary, baseline/target/transition, evidence, and requested language edition. Check `diagram_list_profiles`: the built-in ArchiMate profile observed in dot-local is `archimate4@4.0.0`. This is a local profile, not an assertion of full normative ArchiMate 4 coverage. Do not silently interpret a 3.2 model as 4, change a pin, or claim Archi/Open Exchange round-trip support from the MCP diagram tools.
2. For an existing model, get the snapshot and matching `diagram_get_model_profile`. Use `diagram_list_views` to select a viewpoint and `diagram_find_model_objects` or `diagram_get_object_usage` to find hidden or reused semantic objects. Use `diagram_get_schema_view` for the mounted type/endpoint vocabulary if useful. A type edge or same-type loop does not prove an instance connection is allowed.
3. Read important relations as source → verb → target. Check direction and required payload with `diagram_get_relationship_options`; verify semantic claims using the selected ArchiMate edition and actual evidence. Do not substitute Association for a rejected dependency or infer runtime data exchange from Serving. Separate observed links, reasoned impact, and gaps.
4. For authorized authoring, reuse semantic IDs across purpose-specific views. Query exact composed types by origin instead of constructing qualified IDs. Preview a guarded batch, then apply and validate with `diagram_validate_model`. If a needed concept or relationship is not expressible, report it rather than silently weakening the design.

For traceability to native project intent or decisions, read the relevant typed source with its native tool, then cite its stable ID and path. Use `objects_relations` for authored native relations where available; it is not an ArchiMate derivation engine. Report language edition, local profile pin, view IDs, evidence versus interpretation, and the exact validation performed. A green preview or validator is not architecture approval or formal conformance.
