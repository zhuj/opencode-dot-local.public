---
name: dot-local-diagrams
description: Choose dot-local GLSP and diagram MCP operations for models, saved views, identity, guarded changes, layout, routing, Studio queries and SVG or Mermaid export. Use the editor workflow for execution ownership.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:dot-local-tasks dot-local:dot-local-estimation dot-local:dot-local-planning dot-local:dot-local-ontology dot-local:archimate-design dot-local:dot-local-archimate dot-local:archimate-designer dot-local:dot-local-diagram-editor dot-local:dot-local-structree-view-structure dot-local:dot-local-structree-view-layout"
---

# Dot-local diagrams

Confirm the project, authorized effects and result: inspection, draft, saved view or source change. For an unfamiliar host, unclear permissions or cache effects:
Load skill `dot-local:dot-local`, then read `references/access-and-effects.md` from its returned base.
Use exact IDs advertised by the same provider if the server name differs. A denial blocks that dependency. Never start services or switch profiles to bypass restrictions.

## Short path for one model

1. Inspect `dot_local_capabilities` if advertised and the connected signatures needed. Metadata does not enable tools. Strict read-only hosts omit diagram tools; ordinary reads can open services. If unavailable, report the gap and use only authorized artifacts. Mounted model edits need not require a native writer, but native source edits do.
2. Discover unknown IDs with `diagram_list_models` and `diagram_list_views`. Keep `diagram_get_model` snapshot document revision and checksum together. Compare raw membership with visible `diagram_get_view` occurrences. Page at one token; restart on drift.
3. For vocabulary inspect `diagram_get_model_profile` summary, then full detail limited to relevant `typeIds`. Check omissions. Catalog profiles do not replace mounted composition. For reuse check `diagram_find_model_objects` or `diagram_get_object_usage` beyond the view. Names alone never establish identity or absence.
4. **Inspection only:** stop after answering from the observed state. Do not plan layout, prepare changes or save. For Studio use `diagram_list_storages`, then `diagram_describe_index` before `diagram_query_index`. Report index freshness separately from source.

## Choose only the requested operation

- **Create:** pin an available profile and version. New models may share native records; use isolated scope only when intended and supported. For [new views](references/recipes-creation.md#example-show-existing-objects-in-a-view) reuse semantic IDs; `@all` is virtual. Never copy a source to place it.
- **Mutate or recover:** keep one writer. Separate authored model, view occurrence and native changes. Follow source-owner guards for canonical records. Request relevant `kinds` and operations or layout sections from `diagram_get_operation_schema`. Reuse schemas only while host, catalog, model and profile pins hold. Choose the supported route **before** preparing arguments:
  - [Prepared batch](references/changes.md): inspect the exact diff; apply only the authorized prepared ID under one request ID. Check that receipt on uncertainty.
  - [Direct generic batch](references/changes.md#hosts-without-preparation-and-specialized-mutations): when preparation is unavailable, review the same guarded operations and verify source before retrying.
  - **Specialized planning or estimation:** their direct mutations take revision and checksum, not a prepared ID or request ID. Follow the matching adapter, then read back the source. Never switch routes to bypass a rejection.
  - Refresh guards after commits. Never replay a write to refresh projection.
- **Layout:** place before routing. For fixed positions use route-only repair. Preserve pins, manual routes, labels and [groups and swimlanes](references/recipes-layout.md#preserve-groups-and-swimlanes). Implicit membership inside a frame does not delete a relationship. Use [balanced routing](references/recipes-routing.md#balanced-routing) for shared lanes. Check diagnostics, fallback positions and unresolved IDs.
- **Export:** discover `diagram_get_svg_capabilities`; follow [SVG export](references/recipes-export.md#svg-view-export) for the exact model and view. Only report complete artifacts for complete results. Distinguish host snapshots, editor working state, Mermaid source and [presentation copies](references/recipes-export.md#presentation-copy). Export does not save or arrange a view.
- **Complex work:** choose the matching [view scenario](references/view-workflows.md) for staged routing, multi-view consistency, dense coverage or conflicts. For separately authorized delegation use the [handoff](assets/diagram-handoff.md); a design-only consultant never prepares writes or delegates execution back. Do not request another blanket approval for an authorized save.

For Structree hierarchy, parent selection or membership load skill `dot-local:dot-local-structree-view-structure`. For card geometry, fan routing or SVG body checks load skill `dot-local:dot-local-structree-view-layout`. Use only the relevant guide; neither route authorizes source changes.

For estimation load skill `dot-local:dot-local-estimation`. For task schedules load skill `dot-local:dot-local-planning`. For predicates load skill `dot-local:dot-local-ontology`. If a companion is unavailable, stop dependent work and report the gap. Continue supported generic operations only.

[Verify](references/view-workflows.md#verify-and-return-evidence) semantics, persistence, projection and visual quality separately. Report model, profile, view, affected IDs, token, checks, omissions and unavailable capabilities.
