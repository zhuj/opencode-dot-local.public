---
name: dot-local-diagrams
description: Read, review, create or edit dot-local GLSP models and view sets through diagram MCP tools. Use for design-to-edit handoffs, prepared changes, receipt recovery, canonical object reuse, scoped or staged layout, preserving pins, groups and swimlanes, overlapping edges and balanced routing, SVG and Mermaid view export, Studio queries, and mind map, dependency or Universal profiles. Route domain semantics, estimation, schedules and ontology questions to the relevant dot-local companion.
metadata:
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "dot-local-estimation dot-local-planning dot-local-ontology archimate-design dot-local-archimate"
---

# Dot-local diagrams

Confirm the project, permitted effects and intended output: read-only review,
draft, saved diagram or native source change. For an unfamiliar host or unclear
access, cache or write effects:
Load skill `dot-local`, then read `references/access-and-effects.md` from its returned base.

## Choose the workflow and mutation owner

For one saved view, use the short path below. Read only the matching
[view workflow](references/view-workflows.md) for a review, scoped layout,
staged routing, multiple views, dense coverage or conflict recovery. Use the
[diagram handoff](assets/diagram-handoff.md) only for delegation; it is not an MCP schema.

Keep one mutation owner for the model and its shared sources. A design-only
delegate returns advice without preparing competing changes or delegating
execution back. Preserve the user's established authority through preview and
apply; an already authorized save needs no second blanket confirmation. If a
needed notation companion is unavailable, stay within the discovered model
semantics and supported generic operations and report the missing guidance.

## Short path for one model

1. Check `dot_local_capabilities` when advertised and the exact input signatures
   for the operations needed. `toolCatalog` and `entryPoints` can be absent.
   Full metadata does not enable tools. Strict read-only hosts omit diagram
   tools; ordinary reads can open services. If unavailable or incompatible with
   the requested effects, use authorized sources or supplied artifacts and
   report the gap. Do not switch profiles or start services to bypass it.
   `optionalRuntime` describes the native writer/index. Mounted model storage
   can support authorized presentation changes, saved view source rules and
   authored model objects without that runtime. For a batch touching native
   sources, check the owning writer and its guards separately; advertised model
   operations do not prove native readiness.
2. Use `diagram_list_models` to resolve an unknown destination. Read
   `diagram_get_model`: keep `snapshot.document.revision` and `snapshot.checksum`
   together. Use `diagram_list_views` to choose a view and `diagram_get_view` to
   inspect visible occurrences. Use the model snapshot for raw membership and
   underlying semantic records. Page at one token; restart if it changes.
3. For vocabulary, use `diagram_get_model_profile` with `detail:"summary"`,
   then `detail:"full"` with the needed `typeIds` only. Resolve exact node, edge
   and view IDs by origin. Check omissions and byte limits before declaring a
   type absent. Use `diagram_list_profiles` and `diagram_get_profile` for catalog
   or new-model questions, not as a substitute for the mounted composition.
4. Check existing semantic IDs, including objects outside saved views, with
   `diagram_find_model_objects` or `diagram_get_object_usage` as needed. A label,
   one page or one view cannot establish identity or model-wide absence.
5. For writes, request only relevant `kinds` and `sections:["operations"]` from
   `diagram_get_operation_schema`; use `sections:["layout"]` for planning. Reuse
   the checked vocabulary and schemas only while the host, tool catalog, model
   and profile pins remain unchanged. Refresh the state token after each commit.

For storage or Studio requests, obtain `storageId` from `diagram_list_storages`.
Use `diagram_describe_index` before `diagram_query_index`, query only discovered
fields and report freshness/generation. Derived rows are not source evidence
or a write channel.

## Change the right layer

- **Canonical source:** use the owning workflow or advertised `structree_schema`, `structree_get` and guarded `structree_patch`, with the source checksum. Native workflow restrictions still apply. `objects_definitions` and `diagram_get_source_schema` describe different scopes. A projected record, relation pointer or port is not a second writable object.
- **Model and view:** use semantic operations for authored modeled entities/edges, and occurrence/layout operations for presentation. Use the same semantic ID across views; `includeObjects` places existing objects without cloning them. `@all` is virtual: ordinary membership edits belong to a saved view.
- **New model:** call `diagram_create_model` only for an authorized new destination. Pin an available `profileId` and `profileVersion`. Managed models may share project records by default; select `sourceScope: "isolated"` when separate native scope is intended and supported. Do not change an existing model's pin or scope as a shortcut.

For a new view, choose [automatic inclusion or explicit placement](references/recipes.md#example-show-existing-objects-in-a-view).
For edits, follow [prepared changes and recovery](references/changes.md). Inspect
the exact guarded preview and apply only the reviewed batch when authorized.
On uncertainty, check the receipt with the original request ID. Never replay a
committed change to refresh its projection.

Use `dot-local-estimation` for semantic estimation trees, `dot-local-planning`
for canonical-task Gantt schedules, and `dot-local-ontology` for predicate and
evidence questions when available. They share source identities, not lifecycle
or calculation semantics. Missing companions do not authorize invented tools.

## Make connections traceable

Place and size nodes before routing. For dense connections, stacked cards or
shared lanes use [balanced routing](references/recipes.md#balanced-routing) when
supported. Keep the chosen arrangement algorithm, or use `preset:"route"` for
fixed positions. Preserve protected routes. Distinguish clean crossings from
shared segments. Inspect diagnostics and unresolved IDs; if the planner fell
back to the original positions, report rerouting, not rearrangement.

## Preserve existing groups

Use the [group-preservation recipe](references/recipes.md#preserve-groups-and-swimlanes)
when rearranging a view whose enclosing groups, pools, or lanes must remain
fixed. Discover support for `preserveGroups:true`; keep the selected finite
algorithm, original frame geometry, source membership, and authorized scope.
Distinguish enclosed members from children displayed outside an owner card.
Report retained regions and no-fit warnings instead of claiming they were
rearranged. Do not infer ownership from an ordinary dependency, type reference,
generic verb, or visual overlap, or rewrite a generated lens's rows as graph
membership.

Composition, aggregation, and equivalent membership edges are implicit while
their member occurrence is inside its assigned owning frame. Verify that they
are omitted from the graph drawing and reappear outside the frame, while other
relationships remain visible. Keep the semantic edges and saved routes intact;
visual containment does not authorize deleting relationships.

## Export a reviewed view

Discover `diagram_get_svg_capabilities` before using `diagram_export_svg` with
the exact model and view IDs. Follow the [SVG export recipe](references/recipes.md#svg-view-export)
and return a complete artifact only when `completeness` is `"complete"`.
Unsupported renderers or output limits are explicit blocked results, not
permission to substitute a different view or silently omit members. SVG is a
rendered image; use the companion Mermaid export for reviewed diagram source.
Host exports read confirmed snapshots; editor exports can include working
content and filters. Export neither arranges nor saves a view. For a separate
presentation copy, follow the [SVG template instructions](references/recipes.md#presentation-copy).

## Verify each claim

Check semantics, persistence, projection and visual quality separately using
the [verification checklist](references/view-workflows.md#verify-and-return-evidence).
Report model, profile pin, view, affected IDs and observed token with the
checks actually made. Name incomplete reads and unavailable capabilities.
